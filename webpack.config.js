const path = require('path');
const CopyPlugin = require('copy-webpack-plugin');
const TerserPlugin = require('terser-webpack-plugin');
const webpack = require('webpack');

// Builds:
//   --mode=production            -> dist/       APP_ENV=PROD (prod API, no test hooks, name without "!TEST/")
//   --mode=development           -> dist/       APP_ENV=dev  (http://localhost:8081, test hooks on)
//   --mode=development --env e2e -> dist-e2e/   APP_ENV=test (http://localhost:8083 = rsrv test-e2e.env, test hooks on, open shadow roots)
module.exports = (env = {}, argv) => {
  const isProduction = argv.mode === 'production';
  const isE2E = Boolean(env.e2e);
  const appEnv = isProduction ? 'PROD' : isE2E ? 'test' : 'dev';

  const entry = {
    bg: './src/bg.ts',
    content: './src/content.tsx',
    sidepanel: './src/sidepanel.tsx',
  };
  // Test harness page: dev/test builds only, never in the prod bundle.
  if (!isProduction) entry['test-harness'] = './src/test-harness.ts';

  const copyPatterns = [
    {
      from: 'manifest.json',
      transform: (content) => {
        if (isProduction) return content.toString().replace('!TEST/', '');
        // Dev/test builds only: test hooks click the menu without a real user gesture (no `activeTab`),
        // so they get the localhost pages by host permission (injection + `tab.url`). Never in prod.
        const manifest = JSON.parse(content.toString());
        manifest.host_permissions = ['http://localhost/*'];
        return JSON.stringify(manifest, null, 2);
      },
    },
    { from: 'sidepanel.html' },
    { from: 'sidepanel.css' },
    { from: 'images', to: 'images', globOptions: { ignore: ['**/logo.svg'] } },
    { from: '_locales', to: '_locales' },
  ];
  if (!isProduction) copyPatterns.push({ from: 'test-harness.html' });

  return {
    entry,
    output: {
      path: path.resolve(__dirname, isE2E ? 'dist-e2e' : 'dist'),
      filename: '[name].js',
      clean: true,
    },
    devtool: isProduction ? false : 'inline-source-map',
    module: {
      rules: [
        { test: /\.tsx?$/, use: 'ts-loader', exclude: /node_modules/ },
        // content.css is bundled into content.js as a string and applied via adoptedStyleSheets
        // — no runtime fetch, not web-accessible.
        { test: /content\.css$/, type: 'asset/source' },
      ],
    },
    resolve: {
      extensions: ['.tsx', '.ts', '.js'],
      alias: { react: 'preact/compat', 'react-dom': 'preact/compat' },
    },
    optimization: {
      minimize: isProduction,
      minimizer: [
        new TerserPlugin({
          terserOptions: {
            compress: {
              drop_debugger: true,
              pure_funcs: ['console.log', 'console.debug'],
            },
            format: { comments: false },
          },
          extractComments: false,
        }),
      ],
    },
    performance: { hints: false },
    plugins: [
      new webpack.DefinePlugin({ 'process.env.APP_ENV': JSON.stringify(appEnv) }),
      new CopyPlugin({ patterns: copyPatterns }),
    ],
  };
};
