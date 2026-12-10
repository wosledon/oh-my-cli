export default {
  scripts: ['dist-bundle/cli.js'],
  fallbackToSource: true,
  publicPackages: ['*'],
  bytecode: true,
  signature: false,
  compress: 'Brotli',
};
