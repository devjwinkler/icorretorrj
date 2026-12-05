import { describe, expect, it } from "vitest";

import { executarNoBancoDeTeste } from "../test/helpers/database.js";

interface TimezoneComparison {
  timeZone: string;
  legacyComparison: boolean;
  utcComparison: boolean;
}

describe("PostgreSQL cleanup timestamp timezone", () => {
  it("compares UTC-naive timestamps consistently in America/Sao_Paulo", async ({ skip }) => {
    let result: TimezoneComparison[];

    try {
      result = await executarNoBancoDeTeste((prisma) =>
        prisma.$transaction(async (transaction) => {
          await transaction.$queryRaw`
            SELECT set_config('TimeZone', 'America/Sao_Paulo', true)
          `;

          return transaction.$queryRaw<TimezoneComparison[]>`
            WITH reference_time AS (
              SELECT
                NOW() AS current_instant,
                NOW() AT TIME ZONE 'UTC' AS utc_timestamp
            )
            SELECT
              current_setting('TimeZone') AS "timeZone",
              utc_timestamp <= current_instant AS "legacyComparison",
              utc_timestamp <= (current_instant AT TIME ZONE 'UTC') AS "utcComparison"
            FROM reference_time
          `;
        }),
      );
    } catch (error) {
      if (
        error instanceof Error &&
        error.name === "PrismaClientInitializationError" &&
        "errorCode" in error &&
        error.errorCode === "P1001"
      ) {
        skip("Banco PostgreSQL de testes indisponível.");
      }

      throw error;
    }

    expect(result).toEqual([
      {
        timeZone: "America/Sao_Paulo",
        legacyComparison: false,
        utcComparison: true,
      },
    ]);
  });
});
