import type {
  ValidatedImovelImage,
  ValidatedImovelImageFile,
} from "../lib/imovel-image.validation.js";
import type { ValidatedLogotipoImage } from "../lib/logotipo-imobiliaria.validation.js";

declare global {
  namespace Express {
    interface Request {
      authenticatedAdmin?: {
        id: string;
        sessionId: string;
        corretorId?: string;
        permissoes?: string[];
      };
      imagensImovel?: ValidatedImovelImage[];
      fotosImovelParaAdicionar?: ValidatedImovelImageFile[];
      logotipoImobiliaria?: ValidatedLogotipoImage;
    }
  }
}

export {};
