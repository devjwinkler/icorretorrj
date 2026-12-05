import { Prisma } from "@prisma/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type PromptOptions = {
  message: string;
  validate: (value: string) => true | string;
};

const prismaMocks = vi.hoisted(() => ({
  input: vi.fn<(options: PromptOptions) => Promise<string>>(),
  password: vi.fn<(options: PromptOptions) => Promise<string>>(),
  loadEnv: vi.fn(),
  bcryptHash: vi.fn(),
  adminFindFirst: vi.fn(),
  adminCreate: vi.fn(),
  transaction: vi.fn(),
  transactionAdminFindFirst: vi.fn(),
  transactionAdminCreate: vi.fn(),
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
    admin: {
      findFirst: prismaMocks.adminFindFirst,
      create: prismaMocks.adminCreate,
    },
    $transaction: prismaMocks.transaction,
    $disconnect: prismaMocks.disconnect,
  },
}));

type TransactionOperation = (
  transaction: Prisma.TransactionClient,
) => Promise<unknown>;

const transactionClient = {
  admin: {
    findFirst: prismaMocks.transactionAdminFindFirst,
    create: prismaMocks.transactionAdminCreate,
  },
} as unknown as Prisma.TransactionClient;

const TRANSACTION_OPTIONS = {
  isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
};
const VALID_NAME = "Admin de Teste";
const VALID_EMAIL = "admin@example.com";
const VALID_PASSWORD = "senha-segura-123";
const PASSWORD_HASH = "bcrypt-hash-for-test";
const ADMIN_EXISTS_MESSAGE =
  "Já existe um administrador cadastrado. Nenhum novo administrador foi criado.";
const DUPLICATE_EMAIL_MESSAGE =
  "Não foi possível criar o administrador com este e-mail.";
const CONCURRENCY_MESSAGE =
  "Não foi possível concluir a criação por concorrência. Tente novamente.";
const GENERIC_ERROR_MESSAGE =
  "Não foi possível criar o administrador. Tente novamente.";
const CANCELLATION_MESSAGE = "Criação do administrador cancelada.";

let disconnectSignal: Promise<void> = Promise.resolve();
let signalDisconnect!: () => void;
let previousExitCode: typeof process.exitCode;

function configureValidPrompts() {
  prismaMocks.input
    .mockResolvedValueOnce(`  ${VALID_NAME}  `)
    .mockResolvedValueOnce(`  ${VALID_EMAIL.toUpperCase()}  `);
  prismaMocks.password.mockResolvedValueOnce(VALID_PASSWORD);
}

async function importarScriptEAguardarConclusao(): Promise<void> {
  const importacao = import("./bootstrap-admin.js");

  await Promise.all([importacao, disconnectSignal]);
}

function expectSerializableTransactions(count: number) {
  expect(prismaMocks.transaction).toHaveBeenCalledTimes(count);

  for (const [callback, options] of prismaMocks.transaction.mock.calls) {
    expect(callback).toEqual(expect.any(Function));
    expect(options).toEqual(TRANSACTION_OPTIONS);
  }
}

function expectPrismaDesconectado() {
  expect(prismaMocks.disconnect).toHaveBeenCalledTimes(1);
}

function criarErroPrisma(code: "P2002" | "P2034") {
  return new Prisma.PrismaClientKnownRequestError("database conflict", {
    code,
    clientVersion: "test",
  });
}

beforeEach(() => {
  vi.resetModules();

  prismaMocks.input.mockReset();
  prismaMocks.password.mockReset();
  prismaMocks.loadEnv.mockReset();
  prismaMocks.bcryptHash.mockReset();
  prismaMocks.adminFindFirst.mockReset();
  prismaMocks.adminCreate.mockReset();
  prismaMocks.transaction.mockReset();
  prismaMocks.transactionAdminFindFirst.mockReset();
  prismaMocks.transactionAdminCreate.mockReset();
  prismaMocks.disconnect.mockReset();

  disconnectSignal = new Promise<void>((resolve) => {
    signalDisconnect = () => resolve();
  });
  prismaMocks.disconnect.mockImplementation(async () => {
    signalDisconnect();
  });

  prismaMocks.adminFindFirst.mockResolvedValue(null);
  prismaMocks.transactionAdminFindFirst.mockResolvedValue(null);
  prismaMocks.transactionAdminCreate.mockResolvedValue({});
  prismaMocks.bcryptHash.mockResolvedValue(PASSWORD_HASH);
  prismaMocks.transaction.mockImplementation(
    async (operation: TransactionOperation) => operation(transactionClient),
  );

  previousExitCode = process.exitCode;
  process.exitCode = undefined;

  vi.spyOn(console, "info").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
  process.exitCode = previousExitCode;
});

describe("bootstrap-admin CLI", () => {
  it("stops before prompting when an administrator already exists", async () => {
    prismaMocks.adminFindFirst.mockResolvedValue({ id: "existing-admin" });

    await importarScriptEAguardarConclusao();

    expect(prismaMocks.adminFindFirst).toHaveBeenCalledWith({
      select: { id: true },
    });
    expect(prismaMocks.input).not.toHaveBeenCalled();
    expect(prismaMocks.password).not.toHaveBeenCalled();
    expect(prismaMocks.transaction).not.toHaveBeenCalled();
    expect(prismaMocks.bcryptHash).not.toHaveBeenCalled();
    expect(prismaMocks.adminCreate).not.toHaveBeenCalled();
    expect(console.error).toHaveBeenCalledWith(ADMIN_EXISTS_MESSAGE);
    expect(process.exitCode).toBe(1);
    expectPrismaDesconectado();
  });

  it("does not create an administrator found by the second check inside the transaction", async () => {
    configureValidPrompts();
    prismaMocks.transactionAdminFindFirst.mockResolvedValue({
      id: "existing-admin",
    });

    await importarScriptEAguardarConclusao();

    expect(prismaMocks.adminFindFirst).toHaveBeenCalledTimes(1);
    expect(prismaMocks.transactionAdminFindFirst).toHaveBeenCalledWith({
      select: { id: true },
    });
    expectSerializableTransactions(1);
    expect(prismaMocks.bcryptHash).not.toHaveBeenCalled();
    expect(prismaMocks.transactionAdminCreate).not.toHaveBeenCalled();
    expect(console.error).toHaveBeenCalledWith(ADMIN_EXISTS_MESSAGE);
    expect(process.exitCode).toBe(1);
    expectPrismaDesconectado();
  });

  it("creates the first administrator and reports success", async () => {
    configureValidPrompts();

    await importarScriptEAguardarConclusao();

    expect(prismaMocks.adminFindFirst).toHaveBeenCalledWith({
      select: { id: true },
    });
    expect(prismaMocks.transactionAdminFindFirst).toHaveBeenCalledWith({
      select: { id: true },
    });
    expectSerializableTransactions(1);
    expect(prismaMocks.transactionAdminCreate).toHaveBeenCalledWith({
      data: {
        nome: VALID_NAME,
        email: VALID_EMAIL,
        senhaHash: PASSWORD_HASH,
      },
    });
    expect(console.info).toHaveBeenCalledWith(
      "Administrador inicial criado com sucesso.",
    );
    expect(console.error).not.toHaveBeenCalled();
    expect(process.exitCode).toBeUndefined();
    expectPrismaDesconectado();
  });

  it("hashes the password with 12 rounds and never sends plaintext to Prisma", async () => {
    configureValidPrompts();

    await importarScriptEAguardarConclusao();

    expect(prismaMocks.bcryptHash).toHaveBeenCalledTimes(1);
    expect(prismaMocks.bcryptHash).toHaveBeenCalledWith(VALID_PASSWORD, 12);
    expect(prismaMocks.transactionAdminCreate).toHaveBeenCalledWith({
      data: {
        nome: VALID_NAME,
        email: VALID_EMAIL,
        senhaHash: PASSWORD_HASH,
      },
    });
    expect(prismaMocks.transactionAdminCreate).not.toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ senha: VALID_PASSWORD }),
      }),
    );
    expectPrismaDesconectado();
  });

  it("maps a P2002 error to the duplicate-email message without retrying", async () => {
    configureValidPrompts();
    prismaMocks.transactionAdminCreate.mockRejectedValueOnce(criarErroPrisma("P2002"));

    await importarScriptEAguardarConclusao();

    expectSerializableTransactions(1);
    expect(prismaMocks.transactionAdminCreate).toHaveBeenCalledTimes(1);
    expect(console.error).toHaveBeenCalledWith(DUPLICATE_EMAIL_MESSAGE);
    expect(process.exitCode).toBe(1);
    expectPrismaDesconectado();
  });

  it("retries after a P2034 conflict and succeeds on the next attempt", async () => {
    configureValidPrompts();
    prismaMocks.transaction.mockRejectedValueOnce(criarErroPrisma("P2034"));

    await importarScriptEAguardarConclusao();

    expectSerializableTransactions(2);
    expect(prismaMocks.transactionAdminFindFirst).toHaveBeenCalledTimes(1);
    expect(prismaMocks.transactionAdminCreate).toHaveBeenCalledTimes(1);
    expect(console.info).toHaveBeenCalledWith(
      "Administrador inicial criado com sucesso.",
    );
    expect(process.exitCode).toBeUndefined();
    expectPrismaDesconectado();
  });

  it("stops after three P2034 attempts", async () => {
    configureValidPrompts();
    prismaMocks.transaction.mockRejectedValue(criarErroPrisma("P2034"));

    await importarScriptEAguardarConclusao();

    expectSerializableTransactions(3);
    expect(prismaMocks.transactionAdminCreate).not.toHaveBeenCalled();
    expect(console.error).toHaveBeenCalledWith(CONCURRENCY_MESSAGE);
    expect(process.exitCode).toBe(1);
    expectPrismaDesconectado();
  });

  it("reports unexpected transaction errors without exposing their details", async () => {
    const error = new Error("sensitive database detail");
    configureValidPrompts();
    prismaMocks.transactionAdminCreate.mockRejectedValueOnce(error);

    await importarScriptEAguardarConclusao();

    expectSerializableTransactions(1);
    expect(console.error).toHaveBeenCalledWith(GENERIC_ERROR_MESSAGE);
    expect(console.error).not.toHaveBeenCalledWith(
      expect.stringContaining(error.message),
    );
    expect(process.exitCode).toBe(1);
    expectPrismaDesconectado();
  });

  it("rejects invalid prompt values and prevents the transaction", async () => {
    prismaMocks.input
      .mockImplementationOnce(async ({ validate }) => {
        expect(validate("   ")).toBe("O nome é obrigatório.");
        return "   ";
      })
      .mockImplementationOnce(async ({ validate }) => {
        expect(validate("email-invalido")).toBe("Informe um e-mail válido.");
        return "email-invalido";
      });
    prismaMocks.password.mockImplementationOnce(async ({ validate }) => {
      expect(validate("curta")).toBe("A senha deve ter pelo menos 12 caracteres.");
      return "curta";
    });

    await importarScriptEAguardarConclusao();

    expect(prismaMocks.transaction).not.toHaveBeenCalled();
    expect(prismaMocks.bcryptHash).not.toHaveBeenCalled();
    expect(prismaMocks.transactionAdminCreate).not.toHaveBeenCalled();
    expect(console.error).toHaveBeenCalledWith(GENERIC_ERROR_MESSAGE);
    expect(process.exitCode).toBe(1);
    expectPrismaDesconectado();
  });

  it.each(["Nome", "E-mail", "Senha"] as const)(
    "treats cancellation in the %s prompt as normal and disconnects Prisma",
    async (promptCancelado) => {
      const cancellation = new Error("prompt cancelled");
      cancellation.name = "ExitPromptError";

      if (promptCancelado === "Nome") {
        prismaMocks.input.mockRejectedValueOnce(cancellation);
      } else {
        prismaMocks.input.mockResolvedValueOnce(VALID_NAME);
      }

      if (promptCancelado === "E-mail") {
        prismaMocks.input.mockRejectedValueOnce(cancellation);
      } else if (promptCancelado === "Senha") {
        prismaMocks.input.mockResolvedValueOnce(VALID_EMAIL);
        prismaMocks.password.mockRejectedValueOnce(cancellation);
      }

      await importarScriptEAguardarConclusao();

      expect(prismaMocks.transaction).not.toHaveBeenCalled();
      expect(prismaMocks.bcryptHash).not.toHaveBeenCalled();
      expect(prismaMocks.adminCreate).not.toHaveBeenCalled();
      expect(prismaMocks.transactionAdminCreate).not.toHaveBeenCalled();
      expect(console.info).toHaveBeenCalledWith(CANCELLATION_MESSAGE);
      expect(console.error).not.toHaveBeenCalled();
      expect(process.exitCode).toBeUndefined();
      expectPrismaDesconectado();
    },
  );

  it("disconnects Prisma when the initial database lookup fails", async () => {
    prismaMocks.adminFindFirst.mockRejectedValueOnce(
      new Error("initial lookup failed"),
    );

    await importarScriptEAguardarConclusao();

    expect(prismaMocks.input).not.toHaveBeenCalled();
    expect(prismaMocks.transaction).not.toHaveBeenCalled();
    expect(console.error).toHaveBeenCalledWith(GENERIC_ERROR_MESSAGE);
    expectPrismaDesconectado();
  });
});
