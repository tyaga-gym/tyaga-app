import assert from "node:assert/strict";
import test from "node:test";
import { createElement, type ComponentProps } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { TorqueChart } from "../src/components/TorqueChart";

type Props = ComponentProps<typeof TorqueChart>;
const rising = { label: "Гантель", values: Array.from({ length: 101 }, (_, i) => i / 2) };
const falling = { label: "Трос", values: Array.from({ length: 101 }, (_, i) => 100 - i) };
const render = (series: Props["series"], position: number, unit = "Н·м") =>
  renderToStaticMarkup(createElement(TorqueChart, { series, position, unit, onPosition: () => assert.fail() }));

test("Обе кривые используют общий максимум, показывают весь участок, отличаются линиями и маркерами", () => {
  const html = render([rising, falling], 25);
  assert.match(html, /Момент силы, Н·м/);
  assert.match(html, /Шкала от 0 до 100 Н·м/);
  assert.match(html, /Начало.*Середина.*Конец/);
  const points = Array.from(html.matchAll(/<polyline points="([^"]+)"/g), m => m[1].split(" "));
  assert.deepEqual(points.map(line => line.length), [101, 101]);
  assert.deepEqual(points.map(line => line.map(pair => pair.split(",").map(Number)).filter(([x]) => [0, 25, 100].includes(x))), [
    [[0, 100], [25, 87.5], [100, 50]],
    [[0, 0], [25, 25], [100, 100]],
  ]);
  assert.equal(html.match(/<polyline [^>]+stroke-dasharray=/g)?.length, 1);
  assert.match(html, /<circle cx="25%" cy="87.5%"/);
  assert.match(html, /<rect x="25%" y="25%"/);
  assert.match(html, /Гантель<\/dt><dd>12,5 Н·м<\/dd>/);
  assert.match(html, /Трос<\/dt><dd>75 Н·м<\/dd>/);
  assert.match(html, /aria-valuetext="25%. Гантель: 12,5 Н·м; Трос: 75 Н·м"/);
});

test("Доступный ползунок охватывает обе границы повтора и сообщает значение единственной серии в сантиметрах", () => {
  for (const position of [0, 100]) {
    const html = render([rising], position, "см");
    assert.match(html, /Плечо силы, см/);
    assert.match(html, /Шкала от 0 до 50 см/);
    assert.equal(html.match(/<polyline /g)?.length, 1);
    const slider = html.match(/<input [^>]+>/)?.[0] ?? "";
    assert.match(slider, /type="range"/);
    assert.match(slider, /aria-label="Положение в повторе"/);
    for (const attr of ['min="0"', 'max="100"', 'step="1"', `value="${position}"`,
      `aria-valuetext="${position}%. Гантель: ${position / 2} см"`]) assert.ok(slider.includes(attr), attr);
  }
});

test("При нулевой шкале обе серии совпадают на базовой линии без выдуманного ненулевого значения", () => {
  const zero = { label: "Без отягощения", values: Array<number>(101).fill(0) };
  const html = render([zero, { ...zero, label: "Без сопротивления" }], 50);
  assert.doesNotMatch(html, /NaN|Infinity|undefined/);
  assert.equal(html.match(/<dd>0 Н·м<\/dd>/g)?.length, 2);
  assert.match(html, /<circle cx="50%" cy="100%"/);
  assert.match(html, /<rect x="50%" y="100%"/);
});
