// Kijani Basket: the FICTIONAL demo minimart (src/assets/demo-brands), the same shop as the till videos (till-shots/shop.js).
const IMG = (n) => `/demo-products/${n}.webp`;
module.exports = {
  business: { name: 'Kijani Basket', type: 'minimart', email: 'owner@kijanibasket.demo', phone: '0711 000 333', address: 'Kahawa West, Nairobi', tax_pin: 'P051234568Y', menu_slug: 'kijani-basket', logo: '/demo-brands/kijani-basket-mark.png', accent: '#1F7A3E' },
  owner: 'Njeri Mwangi',
  branches: [{ id: 'br-1', name: 'Kahawa West', code: 'KW', city: 'Nairobi', address: 'Kahawa West, next to the stage', is_main: true }, { id: 'br-2', name: 'Githurai', code: 'GT', city: 'Nairobi', address: 'Githurai 45, market road' }],
  staff: [
    { id: 'u-manager', name: 'Njeri', role: 'Manager', branch: 'br-1', phone: '0722 200 001' }, { id: 'u-cashier', name: 'Kevin', role: 'Cashier', branch: 'br-1', phone: '0722 200 002' },
    { id: 'u-cashier2', name: 'Mercy', role: 'Cashier', branch: 'br-1', phone: '0722 200 003' }, { id: 'u-stock', name: 'Omondi', role: 'Storekeeper', branch: 'br-1', phone: '0722 200 004' },
    { id: 'u-wl-manager', name: 'Wafula', role: 'Manager', branch: 'br-2', phone: '0722 200 006' }, { id: 'u-wl-cashier', name: 'Akinyi', role: 'Cashier', branch: 'br-2', phone: '0722 200 007' },
  ],
  tills: { 'br-1': ['Counter 1', 'Counter 2'], 'br-2': ['Counter 1'] },
  menus: [{ id: 'm1', name: 'Groceries' }, { id: 'm2', name: 'Beverages' }, { id: 'm3', name: 'Household' }, { id: 'm4', name: 'Personal care' }],
  categories: [
    { id: 'c1', name: 'Dairy and eggs', menu: 'm1' }, { id: 'c2', name: 'Bakery', menu: 'm1' }, { id: 'c3', name: 'Butchery', menu: 'm1' }, { id: 'c4', name: 'Fresh produce', menu: 'm1' },
    { id: 'c5', name: 'Flour, rice and sugar', menu: 'm1' }, { id: 'c6', name: 'Drinks', menu: 'm2' }, { id: 'c7', name: 'Snacks', menu: 'm2' }, { id: 'c8', name: 'Soap', menu: 'm4' },
  ],
  products: [
    ['sp1', 'Fresh Milk 500ml', 65, 'c1', 'fresh-milk', 52], ['sp2', 'Milk 1L', 120, 'c1', 'milk-1l', 98], ['sp3', 'Eggs (tray of 30)', 450, 'c1', 'eggs', 380],
    ['sp4', 'White Bread 400g', 65, 'c2', 'white-bread', 55], ['sp5', 'Brown Bread 600g', 90, 'c2', 'brown-bread', 74],
    ['sp6', 'Beef (per kg)', 650, 'c3', 'beef', 520, { sold_by: 'weight', unit_label: 'kg', barcode: null, plu_code: '101' }], ['sp7', 'Tomatoes (per kg)', 120, 'c4', 'tomatoes', 80, { sold_by: 'weight', unit_label: 'kg', barcode: null, plu_code: '102' }],
    ['sp8', 'Sukuma Wiki (bunch)', 20, 'c4', 'sukuma-wiki', 12], ['sp9', 'Maize Flour 2kg', 185, 'c5', 'maize-flour', 158], ['sp10', 'Rice 1kg', 220, 'c5', 'rice', 180],
    ['sp11', 'Sugar 1kg', 160, 'c5', 'sugar', 138], ['sp12', 'Cooking Oil 1L', 340, 'c5', 'cooking-oil', 290], ['sp13', 'Soda 500ml', 80, 'c6', 'soda', 58],
    ['sp14', 'Water 1L', 70, 'c6', 'water', 45], ['sp15', 'Mango Juice 1L', 180, 'c6', 'juice', 135], ['sp16', 'Crisps 100g', 120, 'c7', 'crisps', 85], ['sp17', 'Bar Soap 800g', 210, 'c8', 'bar-soap', 170],
  ].map(([id, name, price, cat, img, cost, x], i) => ({ id, name, price, cat, image: IMG(img), cost, track_stock: true, barcode: String(6161100000001 + i), ...(x || {}) })),
  variants: {}, modifiers: {},
  orderTypes: [['retail', 1]],
  tables: 0,
  basket: [['sp2', 5], ['sp9', 4], ['sp4', 5], ['sp11', 3], ['sp12', 2], ['sp1', 3], ['sp13', 3], ['sp7', 2], ['sp8', 3], ['sp10', 2], ['sp16', 2], ['sp3', 1], ['sp6', 1], ['sp17', 1]],
  spend: [['Supplies', 'Carrier bags', 1200], ['Transport', 'Wholesaler run', 1500], ['Supplies', 'Cleaning supplies', 900], ['Repairs', 'Fridge service', 4500], ['Utilities', 'KPLC tokens', 2500]],
  customers: [['Mama Mboga Wanjiku', '0722 000 444'], ['St. Mary’s School kitchen', '0733 111 555'], ['Hotel Kahawa', '0711 222 666'], ['Joseph Mutiso', '0712 987 654'], ['Ann Chebet', '0723 765 432']],
  suppliers: [['Brookside Dairy', 'Milk and yoghurt'], ['Unga Ltd', 'Maize flour'], ['Mumias Sugar', 'Sugar'], ['Bidco Africa', 'Cooking oil and soap']],
};
