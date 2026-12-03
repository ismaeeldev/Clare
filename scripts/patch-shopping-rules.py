# One-off maintenance script used to widen the shopping-list product rules (final audit: 3 dried/coconut/sprout items fell into "Autres").
import re
p = 'src/lib/shoppingList.ts'
s = open(p, encoding='utf-8').read()

def rep(a, b):
    global s
    assert s.count(a) == 1, a[:70]
    s = s.replace(a, b)

# nut butters must not be filed as dairy butter
rep('  { re: /^beurre/, name: "Beurre", aisle: DAIRY },',
    '  { re: /beurre de (cacahuete|amande|cajou|noix|sesame|noisette)|puree d amande|puree de cacahuete|pate a tartiner/, name: "Purée / beurre d\'oléagineux", aisle: PANTRY },\n  { re: /^beurre/, name: "Beurre", aisle: DAIRY },')
# cheeses and fermented dairy
rep('{ re: /fromage/, name: "Fromage", aisle: DAIRY },',
    '{ re: /fromage|mozzarella|ricotta|mascarpone|burrata|halloumi|cheddar|comte|gruyere|reblochon|camembert|brie/, name: "Fromage", aisle: DAIRY },\n  { re: /skyr|kefir|lait ribot|petit suisse/, name: "Skyr / kéfir", aisle: DAIRY },')
# fish / seafood
rep('{ re: /cabillaud|colin|merlu|dorade|poisson/, name: "Poisson blanc", aisle: MEAT },',
    '{ re: /cabillaud|colin|merlu|dorade|poisson|truite|lieu |bar |sole|julienne|lotte|raie/, name: "Poisson blanc", aisle: MEAT },\n  { re: /moule|calmar|poulpe|huitre|coquille|seiche|langoustine|homard|crabe/, name: "Fruits de mer", aisle: MEAT },\n  { re: /merguez|saucisse|kefta|boulette|chipolata|foie|rognon/, name: "Viande transformée / abats", aisle: MEAT },\n  { re: /tofu|tempeh|seitan|steak vegetal|proteine de soja/, name: "Tofu / tempeh / seitan", aisle: MEAT },')
# pantry additions (before the olive rule so specific wins)
rep('  { re: /olive/, name: "Olives", aisle: PANTRY },',
    '  { re: /sauce tomate|passata|concentre de tomate|coulis/, name: "Sauce tomate / concentré", aisle: PANTRY },\n  { re: /haricot noir|haricot rouge|pois casse|feve|haricot mungo/, name: "Légumineuses sèches", aisle: PANTRY },\n  { re: /chapelure|fecule|maizena|amidon|bicarbonate|cacao|chocolat|compote|creme de marron|biscuit|cracker|galette de riz|galette de mais|tapioca|agar/, name: "Épicerie sucrée / divers", aisle: PANTRY },\n  { re: /eau de coco|jus (de|d) (pomme|raisin|orange)/, name: "Boissons", aisle: PANTRY },\n  { re: /sauce|harissa|pesto|ketchup|mayonnaise|tapenade|miso|nuoc|worcester/, name: "Sauces & condiments", aisle: SPICE },\n  { re: /olive/, name: "Olives", aisle: PANTRY },')
# spices and dried herbs
rep('{ re: /herbe de provence|origan|thym|romarin|laurier|aneth sec|sumac|muscade|piment|epice/, name: "Herbes & épices", aisle: SPICE },',
    '{ re: /herbe de provence|origan|thym|romarin|laurier|aneth sec|sumac|muscade|piment|epice|cardamome|girofle|safran|fenugrec|badiane|anis|zaatar|za atar|baharat|persil sec|basilic sec|cerfeuil|estragon|sauge|poudre d ail|poudre d oignon|ail en poudre|oignon en poudre|ail granule|levure nutritionnelle/, name: "Herbes & épices", aisle: SPICE },')
# dried fruit / coconut
rep('{ re: /pruneau/, name: "Pruneaux", aisle: NUTS },',
    '{ re: /pruneau/, name: "Pruneaux", aisle: NUTS },\n  { re: /abricot sec|canneberge|cranberr|goji|figue seche|mangue sechee|fruit sec|banane sechee|baie sechee/, name: "Fruits secs", aisle: NUTS },\n  { re: /flocon de coco|coco rape|copeaux de coco/, name: "Noix de coco râpée", aisle: NUTS },')
rep('{ re: /datte/, name: "Dattes", aisle: NUTS },', '{ re: /datte|figue/, name: "Dattes", aisle: NUTS },')
# fresh vegetables and fruit
rep('{ re: /champignon/, name: "Champignons", aisle: FV },',
    '{ re: /champignon/, name: "Champignons", aisle: FV },\n  { re: /pousse|cresson|mache|endive|asperge|artichaut|petit poi|blette|panais|topinambour|edamame|mais frais|chou kale|kale|chou rave|rutabaga|celeri rave/, name: "Légumes verts & primeurs", aisle: FV },')
rep('{ re: /mangue/, name: "Mangue", aisle: FV },',
    '{ re: /mangue/, name: "Mangue", aisle: FV },\n  { re: /melon|pasteque|kiwi|ananas|poire|peche|nectarine|prune|abricot|raisin frais|grenade|papaye|fruit de la passion|figue fraiche/, name: "Fruits frais", aisle: FV },\n  { re: /citron vert|lime/, name: "Citron vert", aisle: FV },')
open(p, 'w', encoding='utf-8', newline='').write(s)
print('patched shopping rules')
