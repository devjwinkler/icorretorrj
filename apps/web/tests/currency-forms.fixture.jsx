import { createRoot } from "react-dom/client";
import ControleParcelas from "../src/components/ControleParcelasPage";
import ControleAlugueis from "../src/components/ControleAlugueisPage";
import { MaskedInput } from "../src/components/MaskedInput";
import PropertyDialog from "../src/components/PropertyDialog";

// Use real forms with read-only fixtures. No requests reach the API.
window.fetch = async (url) => {
  const pessoas = /proprietarios|inquilinos/.test(url);
  const registros = pessoas ? [{ id: "1", nome: "Teste", cpf: "00000000000" }] : [];
  return Response.json({ planos: [], nome: "Teste", registros, paginacao: { total: registros.length } });
};
const forms = {
  mensagens: <form>{["cpf", "cnpj", "document", "cep", "phone", "currency", "percentage"].map(kind =>
    <MaskedInput key={kind} name={kind} kind={kind} defaultValue="1!" />
  )}</form>,
  parcelas: <ControleParcelas />,
  alugueis: <ControleAlugueis />,
  imoveis: <PropertyDialog dialog={{ kind: "new" }} categories={[]} onClose={() => {}} />,
};
createRoot(document.body.appendChild(document.createElement("main"))).render(forms[location.hash.slice(1)]);
