import { h } from './dom.js';

// Small form pieces shared by the add/plan sheet, the food picker and the voice review screen.

export function chip(label, color, pressed, onClick) {
  return h('button', { type: 'button', class: 'chip', 'aria-pressed': String(pressed), onclick: onClick },
    color && h('span', { class: 'dot', style: { '--dot': color } }), label);
}

export function field(label, input, hint) {
  return h('label', { class: 'field' }, h('span', { class: 'field-label', text: label }), input,
    hint && h('span', { class: 'field-hint', text: hint }));
}

export const numberInput = (value, extra = {}) =>
  h('input', { class: 'input', type: 'number', inputmode: 'decimal', min: '0', step: 'any', value, ...extra });
