// Mama Lishe Grill: the FICTIONAL demo restaurant (src/assets/demo-brands), the same business as the till videos
// (till-shots/mock.js): its two branches, its people, its menu (with the photos the till shows) and its tables.
const IMG = (n) => `/demo-products/${n}.webp`;
module.exports = {
  business: { name: 'Mama Lishe Grill', type: 'restaurant', email: 'owner@mamalishe.demo', phone: '0711 000 222', address: 'Ngong Road, Nairobi', tax_pin: 'P051234567X', menu_slug: 'mama-lishe-grill', logo: '/demo-brands/mama-lishe-grill-mark.png', accent: '#E4572E' },
  owner: 'Achieng Odhiambo',
  branches: [{ id: 'br-1', name: 'Ngong Road', code: 'NG', city: 'Nairobi', address: 'Ngong Road, opp. Prestige Plaza', is_main: true }, { id: 'br-2', name: 'Westlands', code: 'WL', city: 'Nairobi', address: 'Woodvale Grove, Westlands' }],
  staff: [
    { id: 'u-manager', name: 'Achieng', role: 'Manager', branch: 'br-1', phone: '0722 100 001' }, { id: 'u-cashier', name: 'Wanjiru', role: 'Cashier', branch: 'br-1', phone: '0722 100 002' },
    { id: 'u-cashier2', name: 'Otieno', role: 'Cashier', branch: 'br-1', phone: '0722 100 003' }, { id: 'u-waiter', name: 'Kamau', role: 'Waiter', branch: 'br-1', phone: '0722 100 004' },
    { id: 'u-chef', name: 'Halima', role: 'Kitchen', branch: 'br-1', phone: '0722 100 005' }, { id: 'u-wl-manager', name: 'Mutua', role: 'Manager', branch: 'br-2', phone: '0722 100 006' },
    { id: 'u-wl-cashier', name: 'Nyokabi', role: 'Cashier', branch: 'br-2', phone: '0722 100 007' },
  ],
  tills: { 'br-1': ['Counter', 'Bar'], 'br-2': ['Front'] },
  menus: [{ id: 'm1', name: 'Main menu' }, { id: 'm2', name: 'Breakfast' }],
  categories: [
    { id: 'c1', name: 'Grill', menu: 'm1', kitchen: true, color: '#E4572E' }, { id: 'c2', name: 'Mains', menu: 'm1', kitchen: true, color: '#F2A541' },
    { id: 'c3', name: 'Sides', menu: 'm1', kitchen: true, color: '#7FB069' }, { id: 'c4', name: 'Drinks', menu: 'm1', kitchen: false, color: '#3C91E6' },
    { id: 'c5', name: 'Breakfast', menu: 'm2', kitchen: true, color: '#9B5DE5' },
  ],
  // [id, name, price, category, photo, cost, extra]
  products: [
    ['p1', 'Nyama Choma 1kg', 1450, 'c1', 'nyama-choma', 820], ['p2', 'Nyama Choma 500g', 800, 'c1', 'nyama-choma-500', 430], ['p3', 'Chicken Wings', 650, 'c1', 'chicken-wings', 310, { has_modifiers: true }],
    ['p4', 'Quarter Chicken', 650, 'c1', 'quarter-chicken', 300], ['p5', 'Half Chicken', 1150, 'c1', 'half-chicken', 560], ['p6', 'Mbuzi Ribs', 950, 'c1', 'mbuzi-ribs', 480],
    ['p7', 'Samosa (2)', 120, 'c1', 'samosa', 45], ['p8', 'Mishkaki', 300, 'c1', 'mishkaki', 140], ['p9', 'Tilapia Whole', 1500, 'c2', 'tilapia', 780],
    ['p10', 'Pilau', 550, 'c2', 'pilau', 210], ['p11', 'Chicken Burger', 650, 'c2', 'chicken-burger', 290, { has_variants: true }], ['p12', 'Beef Burger', 750, 'c2', 'beef-burger', 330],
    ['p13', 'Chips Masala', 300, 'c3', 'chips-masala', 95, { has_variants: true }], ['p14', 'Kachumbari', 150, 'c3', 'kachumbari', 40], ['p15', 'Ugali', 100, 'c3', 'ugali', 25],
    ['p16', 'Chapati', 50, 'c3', 'chapati', 15], ['p17', 'Passion Juice', 250, 'c4', 'passion-fruit', 70, { track_stock: false }], ['p18', 'Soda 500ml', 100, 'c4', 'soda', 55, { track_stock: true }],
    ['p19', 'Masala Tea', 120, 'c4', 'masala-tea', 30], ['p20', 'Water 500ml', 80, 'c4', 'water', 35, { track_stock: true }],
  ].map(([id, name, price, cat, img, cost, x]) => ({ id, name, price, cat, image: IMG(img), cost, ...(x || {}) })),
  variants: { p11: [{ name: 'Spice', kind: 'choice', options: [['Normal', 0], ['Spicy', 0]] }], p13: [{ name: 'Size', kind: 'upgrade', options: [['Regular', 0], ['Large', 100]] }] },
  modifiers: { p3: [{ name: 'Dips', options: [['Garlic', 50], ['Peri-peri', 50]] }] },
  orderTypes: [['dine_in', 0.55], ['takeaway', 0.3], ['delivery', 0.15]],
  tables: 8,
  // What a sale is made of: a few dishes and a drink (product ids, weighted).
  basket: [['p1', 3], ['p3', 4], ['p13', 5], ['p11', 3], ['p9', 1], ['p10', 2], ['p14', 3], ['p15', 3], ['p17', 4], ['p18', 4], ['p19', 3], ['p5', 2], ['p8', 2], ['p16', 2]],
  spend: [['Supplies', 'Charcoal & gas', 3200], ['Transport', 'Market run', 800], ['Supplies', 'Cooking oil (20L)', 1500], ['Repairs', 'Fridge service', 4500], ['Utilities', 'KPLC tokens', 2000]],
  customers: [['Acme Offices', '0722 000 111'], ['Riverside Apartments', '0733 222 333'], ['Juma (staff)', '0711 555 777'], ['Grace Wambui', '0712 345 678'], ['Peter Kariuki', '0723 456 789']],
  suppliers: [['Kenchic Ltd', 'Chicken and eggs'], ['Mama Fua Butchery', 'Goat and beef'], ['Bidco Africa', 'Cooking oil'], ['Coca-Cola Beverages', 'Sodas and water']],
};
