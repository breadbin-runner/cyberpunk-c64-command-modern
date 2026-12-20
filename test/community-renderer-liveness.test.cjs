'use strict';
const test = require('node:test'),
  assert = require('node:assert/strict'),
  fs = require('node:fs'),
  path = require('node:path'),
  babel = require('@babel/core');
test('generated renderer has no unreferenced variable or function bindings', () => {
  const file = path.join(__dirname, '../dist/adapted-source.jsx');
  const ast = babel.parseSync(fs.readFileSync(file, 'utf8'), {
      configFile: false,
      babelrc: false,
      parserOpts: { plugins: ['jsx'] },
    }),
    unused = [];
  babel.traverse(ast, {
    Scope(p) {
      for (const [name, binding] of Object.entries(p.scope.bindings)) {
        if (
          binding.scope !== p.scope ||
          binding.referenced ||
          !(binding.path.isFunctionDeclaration() || binding.path.isVariableDeclarator())
        )
          continue;
        unused.push(`${name}:${binding.path.node.loc.start.line}`);
      }
    },
  });
  assert.deepEqual(unused, []);
});
test('main-process modules have no unreferenced top-level bindings', () => {
  const root = path.join(__dirname, '../src'),
    unused = [];
  for (const name of fs.readdirSync(root, { recursive: true }).filter(name => name.endsWith('.cjs'))) {
    const ast = babel.parseSync(fs.readFileSync(path.join(root, name), 'utf8'), {
      configFile: false,
      babelrc: false,
      parserOpts: { sourceType: 'unambiguous' },
    });
    babel.traverse(ast, {
      Program(p) {
        for (const [id, binding] of Object.entries(p.scope.bindings)) {
          // A logical assignment reads its left side, although Babel counts it as a write.
          const logicalRead = binding.constantViolations.some(
            v => v.isAssignmentExpression() && ['||=', '&&=', '??='].includes(v.node.operator)
          );
          if (!binding.referenced && !logicalRead) unused.push(`${name}:${id}`);
        }
      },
    });
  }
  assert.deepEqual(unused, []);
});
