// FR-007, SC-004: any accidental network call fails the test.
globalThis.fetch = () => {
  throw new Error('network disabled in tests');
};
