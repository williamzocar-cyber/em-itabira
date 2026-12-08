import {
  BedDouble,
  BriefcaseBusiness,
  CircleDot,
  Croissant,
  Droplets,
  Dumbbell,
  Hammer,
  Landmark,
  PawPrint,
  Pill,
  PlugZap,
  Sandwich,
  Scissors,
  Shirt,
  ShoppingBag,
  ShoppingCart,
  Sparkles,
  Stethoscope,
  Utensils,
  Wrench,
  type LucideIcon,
} from "lucide-react";
import type { PlaceCategory } from "@/lib/places/schema";

// Keep in sync with CATEGORY_ICON_NAMES in scripts/gen-category-icons.mjs (tested).
export const CATEGORY_ICONS: Record<PlaceCategory, LucideIcon> = {
  restaurante: Utensils,
  lanchonete: Sandwich,
  padaria: Croissant,
  mercado_supermercado: ShoppingCart,
  farmacia: Pill,
  clinica_saude: Stethoscope,
  pet: PawPrint,
  oficina_mecanica: Wrench,
  salao_beleza: Scissors,
  construcao: Hammer,
  eletricista: PlugZap,
  encanador: Droplets,
  diarista_limpeza: Sparkles,
  hotel_pousada: BedDouble,
  banco: Landmark,
  academia: Dumbbell,
  loja_roupas: Shirt,
  loja_geral: ShoppingBag,
  servicos_gerais: BriefcaseBusiness,
  outro: CircleDot,
};

export function CategoryIcon({
  category,
  className,
}: {
  category: PlaceCategory;
  className?: string;
}) {
  const Icon = CATEGORY_ICONS[category];
  return <Icon aria-hidden="true" className={className} />;
}
