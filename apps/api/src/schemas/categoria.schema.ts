import { z } from "zod";

export const nomeCategoriaSchema = z
  .string()
  .trim()
  .min(2, "O nome da categoria deve ter pelo menos 2 caracteres.")
  .max(100, "O nome da categoria deve ter no máximo 100 caracteres.");

export const categoriaIdSchema = z.string().uuid("Informe uma categoria válida.");

export const criarCategoriaSchema = z
  .object({
    nome: nomeCategoriaSchema,
  })
  .strict("A requisição contém campos não permitidos.");

export const atualizarCategoriaSchema = z
  .object({
    nome: nomeCategoriaSchema,
  })
  .strict("A requisição contém campos não permitidos.");

const ativaSchema = z.enum(["true", "false"]).transform((value) => value === "true");

export const listarCategoriasSchema = z
  .object({
    ativa: ativaSchema.optional(),
  })
  .strict("A consulta contém parâmetros não permitidos.");

export type CriarCategoriaInput = z.infer<typeof criarCategoriaSchema>;
export type AtualizarCategoriaInput = z.infer<typeof atualizarCategoriaSchema>;
export type ListarCategoriasInput = z.infer<typeof listarCategoriasSchema>;
