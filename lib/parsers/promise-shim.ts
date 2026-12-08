// pdfjs-dist 4.x (resolved via ^4.0.379) calls Promise.withResolvers at module
// evaluation time, which older runtimes (Node 20, some browsers) lack. This
// side-effect module must be imported BEFORE any pdfjs-dist import.

type PromiseWithResolvers = <T>() => {
  promise: Promise<T>;
  resolve: (value: T) => void;
  reject: (reason?: unknown) => void;
};

if (typeof (Promise as unknown as { withResolvers?: unknown }).withResolvers !== 'function') {
  (Promise as unknown as { withResolvers: PromiseWithResolvers }).withResolvers =
    function withResolvers<T>() {
      let resolve!: (value: T) => void;
      let reject!: (reason?: unknown) => void;
      const promise = new Promise<T>((res, rej) => {
        resolve = res;
        reject = rej;
      });
      return { promise, resolve, reject };
    };
}

export {};
