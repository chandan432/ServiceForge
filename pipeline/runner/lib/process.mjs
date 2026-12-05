// Child-process control for pipeline stages: line streaming, log capture, a hard
// time limit, and process-group kill so a timed-out stage leaves nothing running.
import { spawn } from "node:child_process";
import { createWriteStream } from "node:fs";

export function runCommand(command, args, {
  cwd, env = {}, timeoutMs = 0, logFile, onLine, input
} = {}) {
  return new Promise(resolve => {
    const child = spawn(command, args, {
      cwd, env: { ...process.env, ...env }, detached: true, stdio: ["pipe", "pipe", "pipe"]
    });
    const log = logFile ? createWriteStream(logFile, { flags: "a" }) : null;
    let tail = "";
    let killedReason = "";
    let buffered = "";

    const kill = reason => {
      if (killedReason) return;
      killedReason = reason;
      try { process.kill(-child.pid, "SIGTERM"); } catch { /* already gone */ }
      setTimeout(() => { try { process.kill(-child.pid, "SIGKILL"); } catch { /* gone */ } }, 3000).unref();
    };
    const timer = timeoutMs > 0 ? setTimeout(() => kill(`time limit ${Math.round(timeoutMs / 1000)}s exceeded`), timeoutMs) : null;

    const consume = (chunk, stream) => {
      const text = chunk.toString();
      log?.write(text);
      tail = (tail + text).slice(-4000);
      if (stream === "stdout" && onLine) {
        buffered += text;
        const lines = buffered.split("\n");
        buffered = lines.pop();
        for (const line of lines) {
          const reason = onLine(line);
          if (reason) kill(reason);
        }
      }
    };
    child.stdout.on("data", chunk => consume(chunk, "stdout"));
    child.stderr.on("data", chunk => consume(chunk, "stderr"));
    child.on("error", error => {
      clearTimeout(timer);
      log?.end();
      resolve({ code: 127, signal: null, killedReason: "", tail: `${tail}\n${error.message}`, spawnError: true });
    });
    child.on("close", (code, signal) => {
      clearTimeout(timer);
      if (buffered && onLine) onLine(buffered);
      log?.end();
      resolve({ code, signal, killedReason, tail });
    });
    if (input !== undefined) child.stdin.end(input);
    else child.stdin.end();
  });
}
