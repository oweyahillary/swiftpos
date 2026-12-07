// Makes the spreadsheets the upload lessons choose (hotels/new-menu-items.xlsx, minimarts/new-products.xlsx), with the
// SheetJS of the web app checkout: node _make-sheets.cjs
const XLSX = require('C:/swiftpos/pos-train/apps/dashboard/node_modules/xlsx');
const make = (file, rows) => { const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows), 'Products'); XLSX.writeFile(wb, file); };
const H = ['name', 'category', 'price', 'cost_price', 'description', 'menu'];
make('C:/swiftpos/pos/apps/website/tools/training/lessons/web/hotels/new-menu-items.xlsx', [H,
  ['Rolex', 'Breakfast', 200, 70, 'Chapati rolled with eggs', ''], ['Spanish Omelette', 'Breakfast', 350, 120, '', ''],
  ['Fruit Salad', 'Desserts', 250, 90, 'Seasonal fruit', 'Main menu'], ['Chicken Wings', 'Grill', 650, 320, '', '']]);
make('C:/swiftpos/pos/apps/website/tools/training/lessons/web/minimarts/new-products.xlsx', [H,
  ['Toothpaste 100g', 'Toothpaste', 150, 110, '', 'Personal care'], ['Yoghurt 500ml', 'Dairy and eggs', 140, 105, '', ''],
  ['Washing Powder 1kg', 'Cleaning', 260, 205, '', 'Household'], ['Sugar 1kg', 'Flour, rice and sugar', 165, 140, '', '']]);
