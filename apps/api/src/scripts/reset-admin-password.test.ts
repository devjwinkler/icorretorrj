import { Prisma } from "@prisma/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type InputOptions = {
  message: string;
  validate: (value: string) => true | string;
};

type PasswordOptions = InputOptions & {
  mask: string;
};

type TransactionOperation = (
  transaction: Prisma.TransactionClient,
) => Promise<unknown>;

const prismaMocks = vi.hoisted(() => ({
  input: vi.fn<(options: InputOptions) => Promise<string>>(),
  password: vi.fn<(options: PasswordOptions) => Promise<string>>(),
  loadEnv: vi.fn(),
  bcryptHash: vi.fn<(senha: string, saltRounds: number) => Promise<string>>(),
  transaction: vi.fn<
    (operation: TransactionOperation) => Promise<unknown>
  >(),
  adminFindUnique: vi.fn(),
  adminUpdate: vi.fn(),
  sessionUpdateMany: vi.fn(),
  disconnect: vi.fn(),
}));

vi.mock("@inquirer/prompts", () => ({
  input: prismaMocks.input,
  password: prismaMocks.password,
}));

vi.mock("bcrypt", () => ({
  default: {
    hash: prismaMocks.bcryptHash,
  },
}));

vi.mock("dotenv", () => ({
  config: prismaMocks.loadEnv,
}));

vi.mock("../config/admin-env.js", () => ({
  adminEnv: {
    ADMIN_DATABASE_URL: "postgresql://test:test@localhost:5432/icorretor_test",
  },
}));

vi.mock("../lib/admin-prisma.js", () => ({
  adminPrisma: {
    $transaction: prismaMocks.transaction,
    $disconnect: prismaMocks.disconnect,
  },
}));

const transactionClient = {
  admin: {
    findUnique: prismaMocks.adminFindUnique,
    update: prismaMocks.adminUpdate,
  },
  sessao: {
    updateMany: prismaMocks.sessionUpdateMany,
  },
} as unknown as Prisma.TransactionClient;

const VALID_EMAIL = "admin@example.com";
const NORMALIZED_EMAIL = "admin@example.com";
const VALID_PASSWORD = "NovaSenha-segura-123";
const PASSWORD_HASH = "bcrypt-hash-for-test";
const ADMIN_ID = "550e8400-e29b-41d4-a716-446655440000";
const ADMIN_NOT_FOUND_MESSAGE =
  "Nenhum administrador foi encontrado para o e-mail informado.";
const PASSWORD_MISMATCH_MESSAGE =
  "A confirmação da nova senha não corresponde à senha informada.";
const SUCCESS_MESSAGE =
  "Senha do administrador redefinida com sucesso. Sessões ativas foram revogadas.";
const CANCELLATION_MESSAGE = "Redefinição de senha cancelada.";
const GENERIC_ERROR_MESSAGE =
  "Não foi possível redefinir a senha do administrador. Tente novamente.";

let disconnectSignal: Promise<void> = Promise.resolve();
let signalDisconnect!: () => void;
let transactionCallbackPromise: Promise<unknown> | undefined;
let previousExitCode: typeof process.exitCode;

function configureValidPrompts(email = `  ${VALID_EMAIL.toUpperCase()}  `) {
  prismaMocks.input.mockResolvedValueOnce(email);
  prismaMocks.password
    .mockResolvedValueOnce(VALID_PASSWORD)
    .mockResolvedValueOnce(VALID_PASSWORD);
}

async function importarScriptEAguardarConclusao(): Promise<void> {
  const importacao = import("./reset-admin-password.js").catch((error: unknown) => {
    signalDisconnect();
    throw error;
  });

  await Promise.all([importacao, disconnectSignal]);
}

function expectPrismaDesconectado() {
  expect(prismaMocks.disconnect).toHaveBeenCalledTimes(1);
}

function expectBuscaDoAdministrador(email = NORMALIZED_EMAIL) {
  expect(prismaMocks.adminFindUnique).toHaveBeenCalledWith({
    where: { email },
    select: { id: true },
  });
}

function expectSemMensagemDeSucesso() {
  expect(console.info).not.toHaveBeenCalledWith(SUCCESS_MESSAGE);
}

function expectErroNaoExposto(error: Error) {
  const chamadasDeConsole = [
    ...vi.mocked(console.error).mock.calls,
    ...vi.mocked(console.info).mock.calls,
  ].flat();
  const mensagensDeConsole = chamadasDeConsole
    .filter((argumento): argumento is string => typeof argumento === "string")
    .join("\n");

  expect(chamadasDeConsole).not.toContain(error);
  expect(mensagensDeConsole).not.toContain(error.message);
}

function expectErroGenericoSemExporDetalhes(error: Error) {
  expect(console.error).toHaveBeenCalledTimes(1);
  expect(console.error).toHaveBeenCalledWith(GENERIC_ERROR_MESSAGE);
  expect(console.info).not.toHaveBeenCalled();
  expectErroNaoExposto(error);
}

beforeEach(() => {
  vi.resetModules();

  prismaMocks.input.mockReset();
  prismaMocks.password.mockReset();
  prismaMocks.loadEnv.mockReset();
  prismaMocks.bcryptHash.mockReset();
  prismaMocks.transaction.mockReset();
  prismaMocks.adminFindUnique.mockReset();
  prismaMocks.adminUpdate.mockReset();
  prismaMocks.sessionUpdateMany.mockReset();
  prismaMocks.disconnect.mockReset();

  disconnectSignal = new Promise<void>((resolve) => {
    signalDisconnect = () => resolve();
  });
  prismaMocks.disconnect.mockImplementation(async () => {
    signalDisconnect();
  });

  transactionCallbackPromise = undefined;
  prismaMocks.transaction.mockImplementation((operation) => {
    transactionCallbackPromise = operation(transactionClient);
    return transactionCallbackPromise;
  });
  prismaMocks.adminFindUnique.mockResolvedValue({ id: ADMIN_ID });
  prismaMocks.adminUpdate.mockResolvedValue({});
  prismaMocks.sessionUpdateMany.mockResolvedValue({ count: 2 });
  prismaMocks.bcryptHash.mockResolvedValue(PASSWORD_HASH);

  previousExitCode = process.exitCode;
  process.exitCode = undefined;

  vi.spyOn(console, "info").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
  process.exitCode = previousExitCode;
});

describe("reset-admin-password CLI", () => {
  it("validates the email and uses its trimmed lowercase form", async () => {
    configureValidPrompts();

    await importarScriptEAguardarConclusao();

    expect(prismaMocks.input).toHaveBeenCalledTimes(1);
    const [inputOptions] = prismaMocks.input.mock.calls[0] ?? [];
    expect(inputOptions?.message).toBe("E-mail do administrador:");
    expect(inputOptions?.validate("email-invalido")).toBe(
      "Informe um e-mail válido.",
    );
    expect(inputOptions?.validate(" admin@example.com ")).toBe(true);
    expectBuscaDoAdministrador();
    expect(prismaMocks.password).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({ message: "Nova senha:", mask: "*" }),
    );
    expect(prismaMocks.password).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({ message: "Confirme a nova senha:", mask: "*" }),
    );
    const [novaSenhaOptions] = prismaMocks.password.mock.calls[0] ?? [];
    const [confirmacaoOptions] = prismaMocks.password.mock.calls[1] ?? [];
    expect(novaSenhaOptions?.validate("12345678901")).toBe(
      "A senha deve ter pelo menos 12 caracteres.",
    );
    expect(novaSenhaOptions?.validate("é".repeat(37))).toBe(
      "A senha deve ter no máximo 72 bytes em UTF-8.",
    );
    expect(confirmacaoOptions?.validate("12345678901")).toBe(
      "A senha deve ter pelo menos 12 caracteres.",
    );
    expect(confirmacaoOptions?.validate("é".repeat(37))).toBe(
      "A senha deve ter no máximo 72 bytes em UTF-8.",
    );
    expectPrismaDesconectado();
  });

  it("reports when the administrator does not exist", async () => {
    configureValidPrompts();
    prismaMocks.adminFindUnique.mockResolvedValue(null);

    await importarScriptEAguardarConclusao();

    expectBuscaDoAdministrador();
    expect(prismaMocks.bcryptHash).not.toHaveBeenCalled();
    expect(prismaMocks.adminUpdate).not.toHaveBeenCalled();
    expect(prismaMocks.sessionUpdateMany).not.toHaveBeenCalled();
    expect(console.error).toHaveBeenCalledWith(ADMIN_NOT_FOUND_MESSAGE);
    expectSemMensagemDeSucesso();
    expect(process.exitCode).toBe(1);
    expectPrismaDesconectado();
  });

  it("does not start a transaction when the password confirmation differs", async () => {
    prismaMocks.input.mockResolvedValueOnce(VALID_EMAIL);
    prismaMocks.password
      .mockResolvedValueOnce(VALID_PASSWORD)
      .mockResolvedValueOnce("OutraSenha-segura-456");

    await importarScriptEAguardarConclusao();

    expect(prismaMocks.transaction).not.toHaveBeenCalled();
    expect(prismaMocks.bcryptHash).not.toHaveBeenCalled();
    expect(prismaMocks.adminUpdate).not.toHaveBeenCalled();
    expect(prismaMocks.sessionUpdateMany).not.toHaveBeenCalled();
    expect(console.error).toHaveBeenCalledWith(PASSWORD_MISMATCH_MESSAGE);
    expectSemMensagemDeSucesso();
    expect(process.exitCode).toBe(1);
    expectPrismaDesconectado();
  });

  it("updates the password and revokes sessions in the transaction", async () => {
    configureValidPrompts(VALID_EMAIL);

    await importarScriptEAguardarConclusao();

    expect(prismaMocks.transaction).toHaveBeenCalledTimes(1);
    expect(prismaMocks.transaction).toHaveBeenCalledWith(expect.any(Function));
    expectBuscaDoAdministrador();
    expect(prismaMocks.adminUpdate).toHaveBeenCalledWith({
      where: { id: ADMIN_ID },
      data: { senhaHash: PASSWORD_HASH },
    });
    expect(prismaMocks.sessionUpdateMany).toHaveBeenCalledWith({
      where: {
        adminId: ADMIN_ID,
        revogadaEm: null,
      },
      data: { revogadaEm: expect.any(Date) },
    });
    expect(
      prismaMocks.adminFindUnique.mock.invocationCallOrder[0],
    ).toBeLessThan(prismaMocks.bcryptHash.mock.invocationCallOrder[0] ?? Infinity);
    expect(
      prismaMocks.bcryptHash.mock.invocationCallOrder[0],
    ).toBeLessThan(prismaMocks.adminUpdate.mock.invocationCallOrder[0] ?? Infinity);
    expect(
      prismaMocks.adminUpdate.mock.invocationCallOrder[0],
    ).toBeLessThan(prismaMocks.sessionUpdateMany.mock.invocationCallOrder[0] ?? Infinity);
    expect(console.info).toHaveBeenCalledWith(SUCCESS_MESSAGE);
    expect(console.error).not.toHaveBeenCalled();
    expect(process.exitCode).toBeUndefined();
    expectPrismaDesconectado();
  });

  it("hashes the new password with 12 rounds and sends only the hash to Prisma", async () => {
    configureValidPrompts(VALID_EMAIL);

    await importarScriptEAguardarConclusao();

    expect(prismaMocks.bcryptHash).toHaveBeenCalledTimes(1);
    expect(prismaMocks.bcryptHash).toHaveBeenCalledWith(VALID_PASSWORD, 12);
    expect(prismaMocks.adminUpdate).toHaveBeenCalledWith({
      where: { id: ADMIN_ID },
      data: { senhaHash: PASSWORD_HASH },
    });
    expect(prismaMocks.adminUpdate).not.toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ senha: VALID_PASSWORD }),
      }),
    );
    expectPrismaDesconectado();
  });

  it("propagates a bcrypt failure through the transaction and skips updates", async () => {
    const error = new Error("bcrypt failure");
    configureValidPrompts(VALID_EMAIL);
    prismaMocks.bcryptHash.mockRejectedValueOnce(error);

    await importarScriptEAguardarConclusao();

    expect(transactionCallbackPromise).toBeDefined();
    await expect(transactionCallbackPromise).rejects.toBe(error);
    expect(prismaMocks.adminUpdate).not.toHaveBeenCalled();
    expect(prismaMocks.sessionUpdateMany).not.toHaveBeenCalled();
    expectErroGenericoSemExporDetalhes(error);
    expectSemMensagemDeSucesso();
    expect(process.exitCode).toBe(1);
    expectPrismaDesconectado();
  });

  it("propagates an administrator lookup failure without updating password or sessions", async () => {
    const error = new Error("administrator lookup failure");
    configureValidPrompts(VALID_EMAIL);
    prismaMocks.adminFindUnique.mockRejectedValueOnce(error);

    await importarScriptEAguardarConclusao();

    expect(transactionCallbackPromise).toBeDefined();
    await expect(transactionCallbackPromise).rejects.toBe(error);
    expectBuscaDoAdministrador();
    expect(prismaMocks.adminUpdate).not.toHaveBeenCalled();
    expect(prismaMocks.sessionUpdateMany).not.toHaveBeenCalled();
    expectErroGenericoSemExporDetalhes(error);
    expectSemMensagemDeSucesso();
    expect(process.exitCode).toBe(1);
    expectPrismaDesconectado();
  });

  it("propagates a password update failure and does not revoke sessions", async () => {
    const error = new Error("password update failure");
    configureValidPrompts(VALID_EMAIL);
    prismaMocks.adminUpdate.mockRejectedValueOnce(error);

    await importarScriptEAguardarConclusao();

    expect(transactionCallbackPromise).toBeDefined();
    await expect(transactionCallbackPromise).rejects.toBe(error);
    expect(prismaMocks.adminUpdate).toHaveBeenCalledWith({
      where: { id: ADMIN_ID },
      data: { senhaHash: PASSWORD_HASH },
    });
    expect(prismaMocks.sessionUpdateMany).not.toHaveBeenCalled();
    expectErroGenericoSemExporDetalhes(error);
    expectSemMensagemDeSucesso();
    expect(process.exitCode).toBe(1);
    expectPrismaDesconectado();
  });

  it("propagates a session revocation failure from the transaction callback", async () => {
    const error = new Error("session revocation failure");
    configureValidPrompts(VALID_EMAIL);
    prismaMocks.sessionUpdateMany.mockRejectedValueOnce(error);

    await importarScriptEAguardarConclusao();

    expect(transactionCallbackPromise).toBeDefined();
    await expect(transactionCallbackPromise).rejects.toBe(error);
    expect(prismaMocks.adminUpdate).toHaveBeenCalledWith({
      where: { id: ADMIN_ID },
      data: { senhaHash: PASSWORD_HASH },
    });
    expect(prismaMocks.sessionUpdateMany).toHaveBeenCalledWith({
      where: {
        adminId: ADMIN_ID,
        revogadaEm: null,
      },
      data: { revogadaEm: expect.any(Date) },
    });
    expectErroGenericoSemExporDetalhes(error);
    expectSemMensagemDeSucesso();
    expect(process.exitCode).toBe(1);
    expectPrismaDesconectado();
  });

  it.each(["email", "nova senha", "confirmação"])(
    "handles cancellation during the %s prompt",
    async (promptStage) => {
      const cancellation = new Error("prompt cancelled");
      cancellation.name = "ExitPromptError";

      if (promptStage === "email") {
        prismaMocks.input.mockRejectedValueOnce(cancellation);
      } else {
        prismaMocks.input.mockResolvedValueOnce(VALID_EMAIL);
        if (promptStage === "nova senha") {
          prismaMocks.password.mockRejectedValueOnce(cancellation);
        } else {
          prismaMocks.password
            .mockResolvedValueOnce(VALID_PASSWORD)
            .mockRejectedValueOnce(cancellation);
        }
      }

      await importarScriptEAguardarConclusao();

      expect(prismaMocks.transaction).not.toHaveBeenCalled();
      expect(prismaMocks.bcryptHash).not.toHaveBeenCalled();
      expect(prismaMocks.adminUpdate).not.toHaveBeenCalled();
      expect(prismaMocks.sessionUpdateMany).not.toHaveBeenCalled();
      expect(console.info).toHaveBeenCalledWith(CANCELLATION_MESSAGE);
      expectSemMensagemDeSucesso();
      expect(console.error).not.toHaveBeenCalled();
      expectErroNaoExposto(cancellation);
      expect(process.exitCode).toBeUndefined();
      expectPrismaDesconectado();
    },
  );

  it("rejects an invalid email returned by the prompt without starting a transaction", async () => {
    prismaMocks.input.mockResolvedValueOnce("email-invalido");

    await importarScriptEAguardarConclusao();

    expect(prismaMocks.password).not.toHaveBeenCalled();
    expect(prismaMocks.transaction).not.toHaveBeenCalled();
    expect(console.error).toHaveBeenCalledWith(GENERIC_ERROR_MESSAGE);
    expectSemMensagemDeSucesso();
    expect(process.exitCode).toBe(1);
    expectPrismaDesconectado();
  });
});
