import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { test } from "node:test";
import assert from "node:assert/strict";
import { exerciseById } from "@tyaga-app/core/lib/catalog";
import { ResistanceDetails } from "../src/components/ResistanceDetails";
import ResistanceLab from "../src/components/ResistanceLab";

const measurements = { armCm: 68.5, upperArmCm: 32, forearmCm: 27 };
const exercise = exerciseById("curl")!;
const context = { measurements, weight: 12.5 };

test("Свернутая карточка не выводит замеры или расчёт. Своим и архивным вариантам расчёт не приписывается", () => {
  const render = (ex = exercise) => renderToStaticMarkup(createElement(ResistanceDetails, { measurements, items: [{ key: "demo", exercise: ex }] }));
  assert.match(render(), /Профиль сопротивления/);
  assert.doesNotMatch(render(), /68[,.]5|36[,.]5|<svg role="img"|<input/);
  assert.equal(render({ ...exercise, catalogRevision: 1 }), "");
  assert.equal(render({ ...exercise, custom: { familyId: exercise.familyId, declaredZones: exercise.primary } }), "");
  assert.equal(render({ ...exercise, recording: { ...exercise.recording, type: "duration" } }), "");
});

test("В списке только схожие движения, происхождение веса и плеча не теряется, мышца и пик описаны отдельно", () => {
  const html = renderToStaticMarkup(createElement(ResistanceLab, { exercise, context }));
  assert.match(html, /12,5 кг · из записи .*36,5 см · из профиля/);
  assert.match(html, /value="curl-preacher-machine"/);
  assert.match(html, /value="curl-cable"/);
  assert.doesNotMatch(html, /value="(?:curl|lateral|bench|squat|rdl)"/);
  assert.match(html, /Пик ≈ .*Н·м/);
  assert.match(html, /Когда мышца длиннее/);
  assert.match(html, /не обязательно совпадает/);
  assert.doesNotMatch(html, /(?:input|select) [^>]*(?: name=|required|type="submit")/);
});

test("Машине без измерений и многосуставному движению не подставляется вес подхода как момент", () => {
  for (const id of ["leg-extension", "chest-press-machine", "squat", "legpress"]) {
    const html = renderToStaticMarkup(createElement(ResistanceLab, { exercise: exerciseById(id)!, context }));
    assert.match(html, /Без численной кривой/);
    assert.doesNotMatch(html, /12,5 кг|<polyline|На графике 101|Пик ≈/);
    assert.match(html, /Когда мышца длиннее/);
  }
  const press = renderToStaticMarkup(createElement(ResistanceLab, { exercise: exerciseById("bench")!, context }));
  assert.match(press, /Нужны данные/);
  assert.doesNotMatch(press, /<polyline/);
  const cable = renderToStaticMarkup(createElement(ResistanceLab, { exercise: exerciseById("curl-cable")!, context }));
  assert.match(cable, /100 Н · пример/);
  assert.doesNotMatch(cable, /12,5 кг|12,5 Н|из записи/);
});
