// Create React App's Jest 27 resolves a package by its `main` field only. Better Auth's packages name most of their
// files in `exports` alone (`better-auth/react`, `@better-auth/core/utils/url`, ...), so a request Jest cannot
// resolve is retried with Node's resolver, which reads `exports`.
module.exports = (request, options) => {
  try {
    return options.defaultResolver(request, options);
  } catch (error) {
    try {
      return require.resolve(request, { paths: [options.basedir] });
    } catch {
      throw error;
    }
  }
};
