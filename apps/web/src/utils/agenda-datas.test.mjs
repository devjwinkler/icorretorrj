import assert from "node:assert/strict";
import { test } from "node:test";
import { dataLocal, horaLocalIso, diasPeriodo, inicioSemana, diasDepois, mesDepois, periodoIso } from "./agenda-datas.ts";

test("horário de São Paulo independente do fuso local",()=>{
  assert.equal(horaLocalIso("2026-12-11T09:00"),"2026-12-11T12:00:00.000Z");
  assert.equal(dataLocal("2026-12-11T02:59:00Z"),"2026-12-10T23:59");
  assert.equal(dataLocal("2018-12-11T12:00:00Z"),"2018-12-11T10:00");
  assert.equal(horaLocalIso("2018-12-11T10:00"),"2018-12-11T12:00:00.000Z");
  assert.throws(()=>horaLocalIso("2018-11-04T00:30"));
});
test("semana começa segunda e atravessa virada de ano",()=>{
  assert.equal(inicioSemana("2027-01-01"),"2026-12-28");
  assert.deepEqual(diasPeriodo("2027-01-01","semana"),["2026-12-28","2026-12-29","2026-12-30","2026-12-31","2027-01-01","2027-01-02","2027-01-03"]);
  assert.equal(diasDepois("2026-12-31",1),"2027-01-01");
  assert.equal(mesDepois("2026-12-31",1),"2027-01-01");
});
test("calendário mensal real, inclusive meses de seis semanas e fevereiro bissexto",()=>{
  const dias=diasPeriodo("2026-12-11","mes");
  assert.equal(dias[0],"2026-11-30");
  assert.equal(dias.at(-1),"2027-01-03");
  assert.equal(dias.length,35);
  assert.equal(diasPeriodo("2026-08-15","mes").length,42);
  assert.ok(diasPeriodo("2028-02-15","mes").includes("2028-02-29"));
});
test("intervalos utilizam início inclusivo e fim exclusivo em São Paulo",()=>{
  assert.deepEqual(periodoIso(["2026-12-11"]),{inicio:"2026-12-11T03:00:00.000Z",fim:"2026-12-12T03:00:00.000Z"});
});
