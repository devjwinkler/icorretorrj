// Pass the Chrome executable as argv[2] and the bundled JSX fixture on stdin.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { text } from "node:stream/consumers";
import { setTimeout as delay } from "node:timers/promises";

const fixture = await text(process.stdin);
const server = createServer((req, res) => {
  if (req.url === "/fixture.js") res.end(fixture);
  else res.end('<!doctype html><meta charset="utf-8"><body><script src="/fixture.js"></script>');
});
await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
const origin = "http://127.0.0.1:" + server.address().port;
const profile = await mkdtemp(join(tmpdir(), "icorretor-currency-"));
const chrome = spawn(process.argv[2], ["--headless=new", "--disable-gpu", "--no-first-run",
  "--remote-debugging-port=0", "--user-data-dir=" + profile, "about:blank"], {stdio:"ignore"});
async function until(fn) {
  const end = Date.now() + 20000;
  while (Date.now() < end) {
    const value = await fn();
    if (value) return value;
    await delay(50);
  }
  throw Error("Tempo excedido: " + fn);
}
try {
  const portFile = await until(() => readFile(join(profile, "DevToolsActivePort"), "utf8").catch(() => ""));
  const pages = await (await fetch("http://127.0.0.1:" + portFile.split(/\r?\n/)[0] + "/json/list")).json();
  const ws = new WebSocket(pages.find(page => page.type === "page").webSocketDebuggerUrl);
  await new Promise(resolve => ws.addEventListener("open", resolve, {once:true}));
  let id = 0;
  async function command(method, params) {
    const request = ++id;
    return new Promise((resolve, reject) => {
      function receive(event) {
        const reply = JSON.parse(event.data);
        if (reply.id !== request) return;
        ws.removeEventListener("message", receive);
        if (reply.error) reject(Error(reply.error.message));
        else resolve(reply.result);
      }
      ws.addEventListener("message", receive);
      ws.send(JSON.stringify({id: request, method, params}));
    });
  }
  async function evaluate(expression) {
    const reply = await command("Runtime.evaluate", {expression, returnByValue:true});
    if (reply.exceptionDetails) throw Error(reply.exceptionDetails.exception?.description);
    return reply.result.value;
  }
  async function press(key) {
    const digit = /^\d$/.test(key);
    const params = {
      key,
      code: digit ? "Digit" + key : key,
      windowsVirtualKeyCode: digit ? key.charCodeAt(0) : key === "Backspace" ? 8 : 46,
    };
    await command("Input.dispatchKeyEvent", {type:"keyDown", ...params, ...(digit && {text:key})});
    await command("Input.dispatchKeyEvent", {type:"keyUp", ...params});
  }
  for (const [form, buttons, label] of [
    ["parcelas", ["Novo plano"], "Valor total"],
    ["alugueis", ["Contratos", "Novo contrato"], "Valor mensal do aluguel"],
    ["imoveis", [], "Preço de venda"],
  ]) {
    await command("Page.navigate", {url: origin + "/" + form + "#" + form});
    for (const button of buttons) {
      await until(() => evaluate(`[...document.querySelectorAll('button')].some(b => b.textContent.trim() === ${JSON.stringify(button)} && !b.disabled && (b.click(), true))`));
    }
    await until(() => evaluate(`[...document.querySelectorAll('label')].some(l => l.textContent.includes(${JSON.stringify(label)}) && l.control && (l.control.focus(), true))`));
    // Zero is below the minimum. A second zero keeps the same formatted draft.
    for (const digit of "00") {
      await press(digit);
      assert.deepEqual(await evaluate("[document.activeElement.value, document.activeElement.validity.customError, document.activeElement.validationMessage]"),
        ["R$ 0,00", true, "O valor deve ser maior ou igual a 0.01."], form);
    }
    await press("Backspace");
    for (const [digits, values] of [
      ["100000", ["0,01","0,10","1,00","10,00","100,00","1.000,00"]],
      ["35000000", ["0,03","0,35","3,50","35,00","350,00","3.500,00","35.000,00","350.000,00"]],
    ]) {
      for (const [index, digit] of [...digits].entries()) {
        await press(digit);
        assert.deepEqual(await evaluate("[document.activeElement.value,document.activeElement.validationMessage]"), ["R$ " + values[index], ""], form + " " + digits.slice(0,index+1));
      }
      await evaluate("document.activeElement.select()");
      await press("Backspace");
      assert.equal(await evaluate("document.activeElement.value"), "");
    }
    // Offsets refer to the displayed text, including the prefix and separators.
    for (const [start, end, key, expected] of [
      [0, 0, "Backspace", "R$ 1.234,56"],
      [0, 0, "Delete", "R$ 234,56"],
      [5, 5, "Backspace", "R$ 234,56"],
      [4, 4, "Delete", "R$ 134,56"],
      [9, 9, "Backspace", "R$ 123,56"],
      [8, 8, "Delete", "R$ 123,46"],
      [11, 11, "Backspace", "R$ 123,45"],
      [11, 11, "Delete", "R$ 1.234,56"],
      [5, 8, "Delete", "R$ 1,56"],
      [4, 5, "Backspace", "R$ 1.234,56"],
      [6, 9, "Backspace", "R$ 12,56"],
      [5, 7, "9", "R$ 194,56"],
      [0, 11, "Delete", ""],
    ]) {
      await evaluate("document.activeElement.select()");
      await press("Backspace");
      for (const digit of "123456") await press(digit);
      await evaluate(`document.activeElement.setSelectionRange(${start}, ${end})`);
      await press(key);
      assert.equal(await evaluate("document.activeElement.value"), expected, form + " " + [start,end,key]);
    }
    for (const digit of "100000") await press(digit);
    await evaluate("document.activeElement.setSelectionRange(5,8)");
    await press("Delete");
    assert.equal(await evaluate("document.activeElement.value"), "R$ 1,00");
    await evaluate("document.activeElement.setSelectionRange(2,4)");
    await press("Delete");
    assert.equal(await evaluate("document.activeElement.value"), "R$ 0,00");
    await press("Delete");
    assert.equal(await evaluate("document.activeElement.value"), "");
    await press("7");
    assert.equal(await evaluate("document.activeElement.value"), "R$ 0,07");
    console.log(form, "OK");
  }
  await command("Page.navigate", {url: origin + "/mensagens#mensagens"});
  await until(() => evaluate("document.querySelector('input[name=cpf]')?.validity.customError"));
  for (const [kind, expected] of Object.entries({
    cpf: "Informe um CPF válido.",
    cnpj: "Informe um CNPJ válido.",
    document: "Informe um CPF ou CNPJ válido.",
    cep: "Informe um CEP válido.",
    phone: "Informe um telefone válido.",
    currency: "Informe um valor monetário válido com até duas casas decimais.",
    percentage: "Informe um percentual válido com até duas casas decimais.",
  })) {
    await evaluate("document.querySelector('form').reset()");
    assert.equal(await evaluate(`document.querySelector('input[name=${kind}]').validationMessage`), expected);
  }
  console.log("Mensagens de validação OK");
  ws.close();
} finally {
  chrome.kill();
  server.close();
  await rm(profile, {recursive:true, force:true, maxRetries:10, retryDelay:200});
}
