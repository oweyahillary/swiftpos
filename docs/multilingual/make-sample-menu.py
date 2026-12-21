import sys
from openpyxl import Workbook
from openpyxl.styles import Font, PatternFill, Alignment, Border, Side
from openpyxl.comments import Comment

OUT = sys.argv[1]
F = 'Arial'
HEAD = Font(name=F, bold=True, color='FFFFFF')
HEAD_FILL = PatternFill('solid', fgColor='0F766E')       # ZapTill teal
NEW_FILL = PatternFill('solid', fgColor='FFF2CC')        # the new Arabic columns
NEW_HEAD_FILL = PatternFill('solid', fgColor='B45309')
BODY = Font(name=F)
AR = Font(name=F, size=12)
thin = Side(style='thin', color='D0D0D0')
BOX = Border(left=thin, right=thin, top=thin, bottom=thin)
RTL = Alignment(horizontal='right', readingOrder=2)

wb = Workbook()

# ── Read me ──────────────────────────────────────────────────────────────
rm = wb.active
rm.title = 'Read me'
lines = [
    ('ZapTill — Menu upload with Arabic names (SAMPLE)', Font(name=F, bold=True, size=14)),
    ('', BODY),
    ('Same upload as today, plus Arabic name columns (highlighted in orange/yellow).', BODY),
    ('• Products tab: name = the English name, name_arabic = the Arabic name. category_arabic = the category\'s Arabic name.', BODY),
    ('• Upgrades & Spices tab: group_arabic and option_arabic = the Arabic names of the choice group and the option.', BODY),
    ('• Keep BOTH names. The English name is how the product is matched, reported and shown to an English-reading cashier.', BODY),
    ('• Leave an Arabic cell blank = that item shows its English name. Put DELETE to clear an Arabic name.', BODY),
    ('• A category\'s Arabic name only needs to be on one row of that category (the first filled one is used).', BODY),
    ('• Fill the rest exactly as the normal template: matched by NAME and UPDATED, never duplicated.', BODY),
    ('', BODY),
    ('How it shows:', Font(name=F, bold=True)),
    ('• A POS set to Arabic shows name_arabic on the product grid, categories and cart; a POS set to English shows name.', BODY),
    ('• Receipt / kitchen ticket print the names in the language(s) chosen in Settings › Business › Languages.', BODY),
    ('', BODY),
    ('Upload it from Dashboard › Products › Menu upload. The business needs Arabic as its second language (Settings › Business › Languages).', Font(name=F, bold=True, color='0F766E')),
    ('The Arabic names here are drafts: the client\'s Arabic reviewer should check them.', Font(name=F, italic=True)),
    ('The Recipe and Ingredients tabs are unchanged (ingredients are never shown to customers), so they are left out here.', Font(name=F, italic=True)),
    ('menu_arabic = the menu\'s Arabic name (Food → طعام); needed on one row of that menu only. Needs database migration 216.', Font(name=F, italic=True)),
]
for i, (t, f) in enumerate(lines, 1):
    c = rm.cell(row=i, column=1, value=t); c.font = f
rm.column_dimensions['A'].width = 120

def sheet(ws, headers, rows, new_cols, widths):
    for j, h in enumerate(headers, 1):
        c = ws.cell(row=1, column=j, value=h)
        c.font = HEAD; c.border = BOX
        c.fill = NEW_HEAD_FILL if h in new_cols else HEAD_FILL
        c.alignment = Alignment(horizontal='center', vertical='center')
    for i, r in enumerate(rows, 2):
        for j, v in enumerate(r, 1):
            h = headers[j - 1]
            c = ws.cell(row=i, column=j, value=v)
            c.border = BOX
            if h in new_cols:
                c.fill = NEW_FILL; c.font = AR; c.alignment = RTL
            else:
                c.font = BODY
            if h in ('price', 'cost_price', 'price_added') and isinstance(v, (int, float)):
                c.number_format = '#,##0'
    for j, w in enumerate(widths, 1):
        ws.column_dimensions[ws.cell(row=1, column=j).column_letter].width = w
    ws.freeze_panes = 'B2'

# ── Products ─────────────────────────────────────────────────────────────
P_HEAD = ['name', 'name_arabic', 'category', 'category_arabic', 'price', 'cost_price', 'description', 'sold_by',
          'unit_label', 'track_stock', 'source', 'is_kitchen', 'tax_type', 'plu_code', 'status', 'menu', 'menu_arabic']
P = [
    # name, arabic, category, cat arabic, price, cost, description, sold_by, unit, track, source, kitchen, tax, plu, status, menu
    ['Crispy Chicken Burger', 'برغر دجاج مقرمش', 'Burgers', 'برغر', 550, '', 'Crispy fillet + house sauce', 'each', 'pc', 'yes', 'central_kitchen', 'yes', 'B', 'BUR01', 'active', 'Food', 'طعام'],
    ['Beef Burger', 'برغر لحم بقري', 'Burgers', '', 600, '', 'Beef patty, cheese, pickles', 'each', 'pc', 'yes', 'central_kitchen', 'yes', 'B', 'BUR02', 'active', 'Food', ''],
    ['Chicken Shawarma', 'شاورما دجاج', 'Shawarma', 'شاورما', 450, '', 'Wrap with garlic sauce', 'each', 'pc', 'yes', 'central_kitchen', 'yes', 'B', 'SHW01', 'active', 'Food', ''],
    ['Beef Shawarma', 'شاورما لحم', 'Shawarma', '', 500, '', 'Wrap with tahini', 'each', 'pc', 'yes', 'central_kitchen', 'yes', 'B', 'SHW02', 'active', 'Food', ''],
    ['Mixed Grill', 'مشاوي مشكّلة', 'Grills', 'مشويات', 1450, '', 'Kebab, chicken, lamb chops', 'each', 'plate', 'yes', 'central_kitchen', 'yes', 'B', 'GRL01', 'active', 'Food', ''],
    ['Nyama Choma (Goat) 1/2 kg', 'لحم ماعز مشوي (نصف كيلو)', 'Grills', '', 900, '', 'With kachumbari', 'each', 'plate', 'yes', 'central_kitchen', 'yes', 'B', 'GRL02', 'active', 'Food', ''],
    ['Chicken Biryani', 'برياني دجاج', 'Rice Dishes', 'أطباق الأرز', 750, '', '', 'each', 'plate', 'yes', 'central_kitchen', 'yes', 'B', 'RIC01', 'active', 'Food', ''],
    ['Beef Pilau', 'أرز بيلاو باللحم', 'Rice Dishes', '', 650, '', '', 'each', 'plate', 'yes', 'central_kitchen', 'yes', 'B', 'RIC02', 'active', 'Food', ''],
    ['Chapati', 'خبز شاباتي', 'Sides', 'أطباق جانبية', 50, '', '', 'each', 'pc', 'yes', 'central_kitchen', 'yes', 'B', 'SID01', 'active', 'Food', ''],
    ['Regular Fries', 'بطاطس مقلية', 'Sides', '', 200, '', '', 'each', 'portion', 'yes', 'central_kitchen', 'yes', 'B', 'SID02', 'active', 'Food', ''],
    ['Mandazi (2 pcs)', 'مندازي (قطعتان)', 'Breakfast', 'فطور', 60, '', '', 'each', 'pc', 'yes', 'central_kitchen', 'yes', 'B', 'BRK01', 'active', 'Food', ''],
    ['Kunafa', 'كنافة', 'Desserts', 'حلويات', 450, '', '', 'each', 'pc', 'yes', 'central_kitchen', 'yes', 'B', 'DES01', 'active', 'Food', ''],
    ['Kenyan Tea', 'شاي كيني', 'Hot Drinks', 'مشروبات ساخنة', 100, '', 'Chai with milk', 'each', 'cup', 'no', 'central_kitchen', 'no', 'B', 'HOT01', 'active', 'Drinks', 'مشروبات'],
    ['Arabic Coffee', 'قهوة عربية', 'Hot Drinks', '', 150, '', '', 'each', 'cup', 'no', 'central_kitchen', 'no', 'B', 'HOT02', 'active', 'Drinks', ''],
    ['Fresh Mango Juice', 'عصير مانجو طازج', 'Cold Drinks', 'مشروبات باردة', 250, '', '', 'each', 'glass', 'no', 'central_kitchen', 'no', 'B', 'CLD01', 'active', 'Drinks', ''],
    ['Soda', 'مشروب غازي', 'Cold Drinks', '', 80, 45, '', 'each', 'bottle', 'yes', 'purchased', 'no', 'B', 'CLD02', 'active', 'Drinks', ''],
    ['Water 500ml', 'ماء 500 مل', 'Cold Drinks', '', 60, 30, '', 'each', 'bottle', 'yes', 'purchased', 'no', 'B', 'CLD03', 'active', 'Drinks', ''],
    ['Samosa (Beef)', '', 'Sides', '', 70, '', 'Example: Arabic left blank → shows "Samosa (Beef)"', 'each', 'pc', 'yes', 'central_kitchen', 'yes', 'B', 'SID03', 'active', 'Food', ''],
]
ws = wb.create_sheet('Products')
sheet(ws, P_HEAD, P, {'name_arabic', 'category_arabic', 'menu_arabic'},
      [26, 26, 14, 18, 9, 10, 32, 9, 10, 11, 16, 10, 9, 9, 9, 9, 14])
ws['B1'].comment = Comment('The product\'s name in Arabic. Blank = the English name is shown.', 'ZapTill')
ws['D1'].comment = Comment('The category\'s name in Arabic. Needed on one row of the category only.', 'ZapTill')

# ── Upgrades & Spices ────────────────────────────────────────────────────
U_HEAD = ['product', 'group', 'group_arabic', 'type', 'option', 'option_arabic', 'price_added', 'notes']
U = [
    ['Soda', 'Drink size', 'حجم المشروب', 'upgrade', '350ml', '350 مل', 0, 'baseline — must be 0'],
    ['Soda', 'Drink size', '', 'upgrade', '1.25L', '1.25 لتر', 130, ''],
    ['Regular Fries', 'Fries size', 'حجم البطاطس', 'upgrade', 'Regular', 'عادي', 0, 'baseline — must be 0'],
    ['Regular Fries', 'Fries size', '', 'upgrade', 'Large', 'كبير', 60, ''],
    ['Crispy Chicken Burger', 'Spice level', 'مستوى التوابل', 'free', 'Mild', 'خفيف', 0, 'free — no price change'],
    ['Crispy Chicken Burger', 'Spice level', '', 'free', 'Spicy', 'حارّ', 0, ''],
    ['Chicken Shawarma', 'Sauce', 'الصلصة', 'free', 'Garlic', 'ثوم', 0, ''],
    ['Chicken Shawarma', 'Sauce', '', 'free', 'Tahini', 'طحينة', 0, ''],
    ['Kenyan Tea', 'Sugar', 'السكر', 'free', 'With sugar', 'مع سكر', 0, ''],
    ['Kenyan Tea', 'Sugar', '', 'free', 'No sugar', 'بدون سكر', 0, ''],
]
wu = wb.create_sheet('Upgrades & Spices')
sheet(wu, U_HEAD, U, {'group_arabic', 'option_arabic'}, [24, 14, 22, 10, 12, 16, 12, 24])

wb.save(OUT)
print('saved', OUT)
