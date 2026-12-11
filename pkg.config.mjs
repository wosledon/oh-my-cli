export default {
  scripts: ['dist-bundle/cli.js'],
  fallbackToSource: true,
  publicPackages: ['*'],
  bytecode: true,
  // Standard pkg binaries use small-icu, which lacks the break-iterator data
  // required by Ink's string-width dependency. SEA uses full-icu Node builds.
  sea: true,
  signature: false,
  compress: 'Brotli',
};
