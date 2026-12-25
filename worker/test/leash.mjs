const held = new Set();

const real = (child) => Number.isInteger(child?.pid) && child.pid > 1 && child.exitCode === null && child.signalCode === null;

export function endGroup(child, signal = "SIGTERM") {
  if (!real(child)) return false;
  try {
    return process.kill(-child.pid, signal);
  } catch {
    return false;
  }
}

const end = () => {
  for (const child of held) endGroup(child, "SIGKILL");
};

export function leash(child) {
  if (!process.listeners("exit").includes(end)) {
    process.on("exit", end);
    for (const name of ["SIGTERM", "SIGINT", "SIGHUP"]) process.on(name, () => setTimeout(() => process.exit(143), 2000).unref());
  }
  held.add(child);
  child.once("exit", () => held.delete(child));
  return child;
}
