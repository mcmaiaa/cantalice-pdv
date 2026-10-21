/**
 * Catálogo de produtos de preço fixo e configuração padrão do Self-Service por peso
 */

export const DEFAULT_PRICE_PER_KG = 60.00;
export const DEFAULT_WEIGHT_GRAMS = 350;

export const FIXED_PRODUCTS_CATALOG = [
  {
    id: 'copo-300',
    name: 'Açaí no Copo 300ml',
    description: 'Tradicional com banana e granola',
    price: 16.00,
    icon: 'fa-glass-water',
    badge: '300 ml',
    colorClass: 'bg-purple-100 text-purple-800'
  },
  {
    id: 'copo-500',
    name: 'Açaí no Copo 500ml',
    description: 'Completo com leite em pó e morango',
    price: 22.00,
    icon: 'fa-mug-hot',
    badge: '500 ml',
    colorClass: 'bg-purple-100 text-purple-800'
  },
  {
    id: 'milkshake-acai',
    name: 'Milkshake de Açaí 400ml',
    description: 'Batido cremoso com calda de frutas',
    price: 18.50,
    icon: 'fa-blender',
    badge: '400 ml',
    colorClass: 'bg-pink-100 text-pink-700'
  },
  {
    id: 'picole-artesanal',
    name: 'Picolé Artesanal de Frutas',
    description: 'Sabores açaí, maracujá ou ninho',
    price: 8.00,
    icon: 'fa-ice-cream',
    badge: 'Unidade',
    colorClass: 'bg-amber-100 text-amber-800'
  },
  {
    id: 'agua-mineral',
    name: 'Água Mineral 500ml',
    description: 'Sem gás, gelada',
    price: 4.50,
    icon: 'fa-bottle-water',
    badge: '500 ml',
    colorClass: 'bg-sky-100 text-sky-800'
  },
  {
    id: 'refrigerante-lata',
    name: 'Refrigerante Lata 350ml',
    description: 'Guaraná ou Cola gelado',
    price: 6.50,
    icon: 'fa-can-food',
    badge: '350 ml',
    colorClass: 'bg-red-100 text-red-700'
  }
];

export const catalog = FIXED_PRODUCTS_CATALOG;

/**
 * Busca um produto de preço fixo pelo ID
 * @param {string} productId
 * @returns {object|undefined}
 */
export function getFixedProductById(productId) {
  return FIXED_PRODUCTS_CATALOG.find((p) => p.id === productId);
}
