import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { createTheme, resolveThemeName } from '../src/tui-theme.js';

const previousTheme = process.env.OH_MY_CLI_THEME;
const previousNoColor = process.env.NO_COLOR;

afterEach(() => {
  if (previousTheme === undefined) delete process.env.OH_MY_CLI_THEME;
  else process.env.OH_MY_CLI_THEME = previousTheme;
  if (previousNoColor === undefined) delete process.env.NO_COLOR;
  else process.env.NO_COLOR = previousNoColor;
});

test('light and high-contrast themes provide distinct palettes', () => {
  assert.equal(createTheme('light').bg, '#f6f8fa');
  assert.equal(createTheme('high-contrast').border, '#ffffff');
  assert.notEqual(createTheme('dark').text, createTheme('light').text);
});

test('NO_COLOR and the none theme disable every color', () => {
  process.env.NO_COLOR = '1';
  assert.equal(resolveThemeName(), 'none');
  assert.ok(Object.values(createTheme()).every((color) => color === undefined));
  delete process.env.NO_COLOR;
  process.env.OH_MY_CLI_THEME = 'none';
  assert.equal(resolveThemeName(), 'none');
});
