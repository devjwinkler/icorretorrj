export type PropertyCategory = string;

export type PropertyPurpose = "VENDA" | "ALUGUEL";
export type PropertyArtwork = "sand" | "blue" | "sage" | "rose";

export interface PropertyPhoto {
  id: string;
  caption: string;
  artwork?: PropertyArtwork;
  url?: string;
}

export type PropertyGallery = PropertyPhoto[];

export interface PropertyListing {
  id: string;
  slug: string;
  title: string;
  description: string;
  category: PropertyCategory;
  categoryId?: string;
  purpose: PropertyPurpose;
  price: string;
  entry?: string;
  street: string;
  number: string;
  complement?: string;
  neighborhood: string;
  city: string;
  state: string;
  postalCode?: string;
  area?: number;
  bedrooms?: number;
  bathrooms?: number;
  parkingSpaces?: number;
  published: boolean;
  createdAt: string;
  publishedAt: string;
  gallery: PropertyGallery;
}

export interface PropertyFormValues {
  title: string;
  description: string;
  category: PropertyCategory;
  purpose: PropertyPurpose;
  price: string;
  entry?: string;
  street: string;
  number: string;
  complement?: string;
  neighborhood: string;
  city: string;
  state: string;
  postalCode?: string;
  area?: number;
  bedrooms?: number;
  bathrooms?: number;
  parkingSpaces?: number;
}

export const propertyCategories: PropertyCategory[] = [
  "Apartamento",
  "Casa",
  "Comercial",
  "Terreno",
];

const galleryArtworks: Record<
  PropertyArtwork,
  readonly [PropertyArtwork, PropertyArtwork, PropertyArtwork]
> = {
  sand: ["sand", "blue", "sage"],
  blue: ["blue", "sage", "sand"],
  sage: ["sage", "sand", "blue"],
  rose: ["rose", "blue", "sand"],
};

export function createIllustrativeGallery(
  propertyId: string,
  artwork: PropertyArtwork,
): PropertyGallery {
  const themes = galleryArtworks[artwork];

  return [
    { id: `${propertyId}-foto-1`, caption: "Fachada", artwork: themes[0] },
    {
      id: `${propertyId}-foto-2`,
      caption: "Ambiente principal",
      artwork: themes[1],
    },
    { id: `${propertyId}-foto-3`, caption: "Detalhes", artwork: themes[2] },
  ];
}

export const propertiesMock = [
  {
    id: "imv-0001",
    slug: "casa-contemporanea-jardim-europa",
    title: "Casa contemporânea no Jardim Europa",
    description:
      "Residência ampla com jardim integrado, acabamentos naturais e ambientes iluminados.",
    category: "Casa",
    purpose: "VENDA",
    price: "1890000.00",
    entry: "250000.00",
    street: "Rua Groenlândia",
    number: "542",
    complement: "Casa 3",
    neighborhood: "Jardim Europa",
    city: "São Paulo",
    state: "SP",
    postalCode: "01434-000",
    area: 286,
    bedrooms: 4,
    bathrooms: 3,
    parkingSpaces: 2,
    published: true,
    createdAt: "2026-11-18T14:30:00.000Z",
    publishedAt: "2026-11-18T14:30:00.000Z",
    gallery: createIllustrativeGallery("imv-0001", "sand"),
  },
  {
    id: "imv-0002",
    slug: "apartamento-varanda-vila-mariana",
    title: "Apartamento com varanda e vista aberta",
    description:
      "Planta funcional, varanda generosa e fácil acesso a serviços e transporte.",
    category: "Apartamento",
    purpose: "VENDA",
    price: "945000.00",
    street: "Rua Domingos de Morais",
    number: "1870",
    neighborhood: "Vila Mariana",
    city: "São Paulo",
    state: "SP",
    postalCode: "04010-200",
    area: 118,
    bedrooms: 3,
    bathrooms: 2,
    parkingSpaces: 1,
    published: true,
    createdAt: "2026-11-16T10:15:00.000Z",
    publishedAt: "2026-11-16T10:15:00.000Z",
    gallery: createIllustrativeGallery("imv-0002", "blue"),
  },
  {
    id: "imv-0003",
    slug: "apartamento-compacto-centro-curitiba",
    title: "Apartamento compacto para alugar no Centro",
    description:
      "Apartamento prático em localização central, próximo a serviços e transporte.",
    category: "Apartamento",
    purpose: "ALUGUEL",
    price: "2600.00",
    street: "Alameda Dr. Muricy",
    number: "820",
    neighborhood: "Centro",
    city: "Curitiba",
    state: "PR",
    postalCode: "80020-040",
    area: 64,
    bedrooms: 2,
    bathrooms: 1,
    parkingSpaces: 1,
    published: true,
    createdAt: "2026-11-12T09:00:00.000Z",
    publishedAt: "2026-11-12T09:00:00.000Z",
    gallery: createIllustrativeGallery("imv-0003", "rose"),
  },
  {
    id: "imv-0004",
    slug: "terreno-residencial-parque-das-flores",
    title: "Terreno residencial no Parque das Flores",
    description:
      "Terreno amplo em bairro residencial, com fácil acesso às principais vias.",
    category: "Terreno",
    purpose: "VENDA",
    price: "420000.00",
    street: "Rua das Azaleias",
    number: "s/n",
    neighborhood: "Parque das Flores",
    city: "Campinas",
    state: "SP",
    postalCode: "13087-610",
    area: 420,
    published: true,
    createdAt: "2026-11-08T16:45:00.000Z",
    publishedAt: "2026-11-08T16:45:00.000Z",
    gallery: createIllustrativeGallery("imv-0004", "sage"),
  },
  {
    id: "imv-0005",
    slug: "sala-comercial-savassi",
    title: "Sala comercial próxima à Praça da Savassi",
    description:
      "Espaço comercial próximo à Praça da Savassi, com estrutura para diferentes atividades.",
    category: "Comercial",
    purpose: "ALUGUEL",
    price: "2800.00",
    street: "Avenida do Contorno",
    number: "6600",
    complement: "Conjunto 804",
    neighborhood: "Savassi",
    city: "Belo Horizonte",
    state: "MG",
    postalCode: "30110-044",
    area: 92,
    published: true,
    createdAt: "2026-11-05T11:20:00.000Z",
    publishedAt: "2026-11-05T11:20:00.000Z",
    gallery: createIllustrativeGallery("imv-0005", "sand"),
  },
  {
    id: "imv-0006",
    slug: "casa-terrea-jardim-america",
    title: "Casa térrea no Jardim América",
    description:
      "Casa térrea com ambientes bem distribuídos em uma região residencial tranquila.",
    category: "Casa",
    purpose: "VENDA",
    price: "735000.00",
    street: "Rua Itapeti",
    number: "94",
    neighborhood: "Jardim América",
    city: "São Paulo",
    state: "SP",
    area: 174,
    bedrooms: 3,
    bathrooms: 2,
    parkingSpaces: 2,
    published: true,
    createdAt: "2026-10-29T13:05:00.000Z",
    publishedAt: "2026-10-29T13:05:00.000Z",
    gallery: createIllustrativeGallery("imv-0006", "blue"),
  },
] satisfies PropertyListing[];
