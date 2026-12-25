// Temporary (DECISIONS.md 86): a worker starts a second worker, shares memory with it and waits
// while the second one writes. The answer is 'ok' only if both really run at the same time.
// The second worker starts from this file (what the engine does) or from a copy held in memory.
let shared = null;
self.onmessage = async event => {
  const data = event.data;
  if (data.start) {
    try {
      const memory = new WebAssembly.Memory({ initial: 1, maximum: 1, shared: true });
      const cells = new Int32Array(memory.buffer);
      let url = self.location.href;
      if (data.start === 'memory') {
        const source = await (await fetch(url)).text();
        url = URL.createObjectURL(new Blob([source], { type: 'text/javascript' }));
      }
      const child = new Worker(url);
      child.onerror = error => postMessage(error.message ? `failed (${error.message})` : 'failed to load');
      child.onmessage = () => {
        child.postMessage('write');
        Atomics.wait(cells, 0, 0, 3000);
        postMessage(Atomics.load(cells, 0) === 1 ? 'ok' : 'no parallel run');
        child.terminate();
      };
      child.postMessage({ memory });
    } catch (error) {
      postMessage(error.name);
    }
  } else if (data === 'write') {
    Atomics.store(shared, 0, 1);
    Atomics.notify(shared, 0);
  } else if (data.memory) {
    shared = new Int32Array(data.memory.buffer);
    postMessage('ready');
  }
};
