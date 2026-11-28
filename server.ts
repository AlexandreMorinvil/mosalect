/**
 * Development & preview bridge server on port 3000.
 *
 * Automatically bootstraps a local Python .venv from requirements.txt on first run
 * if fastapi/uvicorn are not yet installed, spawns the Python FastAPI backend (uvicorn)
 * on 127.0.0.1:8765, proxies /api/* and /covers/* requests to FastAPI, and serves the
 * Vite React frontend on port 3000 so the entire stack runs with one command.
 */
import 'dotenv/config';
import express from 'express';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { createServer as createViteServer } from 'vite';

const PORT = 3000;
const FASTAPI_HOST = '127.0.0.1';
const FASTAPI_PORT = Number(process.env.FASTAPI_PORT || 8765);

function getVenvPythonPath(): string {
  return process.platform === 'win32'
    ? path.resolve(process.cwd(), '.venv', 'Scripts', 'python.exe')
    : path.resolve(process.cwd(), '.venv', 'bin', 'python');
}

function getSystemPython(): string {
  return process.platform === 'win32' ? 'python' : 'python3';
}

function hasFastApiDeps(pythonBin: string): boolean {
  const res = spawnSync(pythonBin, ['-c', 'import fastapi, uvicorn, httpx, PIL, dotenv'], {
    cwd: process.cwd(),
    stdio: 'ignore',
  });
  return res.status === 0;
}

function ensurePythonEnvironment(): string {
  const venvPython = getVenvPythonPath();
  if (fs.existsSync(venvPython) && hasFastApiDeps(venvPython)) {
    return venvPython;
  }

  const sysPython = getSystemPython();
  if (hasFastApiDeps(sysPython)) {
    return sysPython;
  }

  console.log('[folio] Bootstrapping Python virtual environment (.venv) from requirements.txt...');

  // 1. Create .venv (falling back to --without-pip if system ensurepip is absent)
  if (!fs.existsSync(venvPython)) {
    const venvAttempt = spawnSync(sysPython, ['-m', 'venv', '.venv'], {
      cwd: process.cwd(),
      stdio: 'inherit',
    });
    if (venvAttempt.status !== 0 || !fs.existsSync(venvPython)) {
      spawnSync(sysPython, ['-m', 'venv', '--without-pip', '.venv'], {
        cwd: process.cwd(),
        stdio: 'inherit',
      });
    }
  }

  if (!fs.existsSync(venvPython)) {
    console.error('[folio] Failed to create Python .venv; falling back to system python.');
    return sysPython;
  }

  // 2. Ensure pip exists inside .venv
  const pipCheck = spawnSync(venvPython, ['-m', 'pip', '--version'], {
    cwd: process.cwd(),
    stdio: 'ignore',
  });
  if (pipCheck.status !== 0) {
    console.log('[folio] Installing pip into .venv...');
    spawnSync(
      venvPython,
      [
        '-c',
        "import urllib.request, tempfile, subprocess, sys; " +
          "p = tempfile.NamedTemporaryFile(suffix='.py', delete=False).name; " +
          "urllib.request.urlretrieve('https://bootstrap.pypa.io/get-pip.py', p); " +
          "subprocess.check_call([sys.executable, p, '--quiet'])",
      ],
      { cwd: process.cwd(), stdio: 'inherit' },
    );
  }

  // 3. Install requirements.txt
  const reqFile = path.resolve(process.cwd(), 'requirements.txt');
  if (fs.existsSync(reqFile)) {
    console.log('[folio] Installing Python backend dependencies...');
    spawnSync(venvPython, ['-m', 'pip', 'install', '--quiet', '-r', reqFile], {
      cwd: process.cwd(),
      stdio: 'inherit',
    });
  }

  return venvPython;
}

function startFastApi(pythonBin: string): ChildProcess {
  const child = spawn(
    pythonBin,
    [
      '-m',
      'uvicorn',
      'backend.main:app',
      '--host',
      FASTAPI_HOST,
      '--port',
      String(FASTAPI_PORT),
    ],
    {
      cwd: process.cwd(),
      env: process.env,
      stdio: 'inherit',
    },
  );

  child.on('exit', (code, signal) => {
    if (code !== 0 && signal !== 'SIGTERM' && signal !== 'SIGINT') {
      console.error(`[fastapi] exited unexpectedly (code=${code}, signal=${signal})`);
    }
  });

  return child;
}

async function waitForFastApi(timeoutMs = 20000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const ok = await new Promise<boolean>((resolve) => {
        const req = http.get(
          { host: FASTAPI_HOST, port: FASTAPI_PORT, path: '/api/health', timeout: 1000 },
          (res) => {
            res.resume();
            resolve(res.statusCode === 200);
          },
        );
        req.on('error', () => resolve(false));
        req.on('timeout', () => {
          req.destroy();
          resolve(false);
        });
      });
      if (ok) return;
    } catch {
      // retry until ready
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  console.warn('[fastapi] health check did not respond within timeout; continuing.');
}

function proxyToFastApi(req: express.Request, res: express.Response): void {
  const proxyReq = http.request(
    {
      hostname: FASTAPI_HOST,
      port: FASTAPI_PORT,
      path: req.originalUrl,
      method: req.method,
      headers: {
        ...req.headers,
        host: `${FASTAPI_HOST}:${FASTAPI_PORT}`,
      },
    },
    (proxyRes) => {
      res.writeHead(proxyRes.statusCode || 502, proxyRes.headers);
      proxyRes.pipe(res, { end: true });
    },
  );

  proxyReq.on('error', (err) => {
    if (!res.headersSent) {
      res.status(502).json({
        detail: `FastAPI backend unavailable: ${err.message}`,
      });
    }
  });

  req.pipe(proxyReq, { end: true });
}

async function main(): Promise<void> {
  const app = express();

  // Stream API and cover image traffic directly to FastAPI (preserves multipart uploads)
  app.use('/api', proxyToFastApi);
  app.use('/covers', proxyToFastApi);

  const isProd = process.env.NODE_ENV === 'production' && fs.existsSync(path.resolve('dist'));
  if (isProd) {
    app.use(express.static(path.resolve('dist')));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve('dist', 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  // Bootstrap Python FastAPI before listening (or right as server starts)
  const pythonBin = ensurePythonEnvironment();
  const fastapiProc = startFastApi(pythonBin);
  const cleanup = () => {
    if (!fastapiProc.killed) {
      fastapiProc.kill('SIGTERM');
    }
  };
  process.on('SIGINT', () => {
    cleanup();
    process.exit(0);
  });
  process.on('SIGTERM', () => {
    cleanup();
    process.exit(0);
  });
  process.on('exit', cleanup);

  await waitForFastApi();

  app.listen(PORT, '0.0.0.0', () => {
    console.log(
      `[folio] Web UI listening on http://localhost:${PORT} -> FastAPI http://${FASTAPI_HOST}:${FASTAPI_PORT}`,
    );
  });
}

main().catch((err) => {
  console.error('[folio] startup error:', err);
  process.exit(1);
});
