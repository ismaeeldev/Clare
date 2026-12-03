# Maintenance script: word boundaries for the short, risky words added to the shopping rules ("semoule" contains "moule" ...).
p = 'src/lib/shoppingList.ts'
s = open(p, encoding='utf-8').read()

def rep(a, b):
    global s
    assert s.count(a) == 1, a[:70]
    s = s.replace(a, b)

rep('/moule|calamar|calmar|poulpe|huitre|coquille|seiche|langoustine|homard|crabe/',
    '/\\bmoules?\\b|calamar|calmar|poulpe|huitre|coquille|seiche|langoustine|homard|crabe/')
rep('/porc|jambon|lardon|bacon|saucisson|chorizo|salami|pancetta|charcuterie/',
    '/\\bporcs?\\b|jambon|lardon|bacon|saucisson|chorizo|salami|pancetta|charcuterie/')
rep('/cabillaud|colin|merlu|dorade|poisson|truite|lieu |bar |sole|julienne|lotte|raie/',
    '/cabillaud|\\bcolin\\b|merlu|dorade|poisson|truite|\\blieu\\b|\\bbar\\b|\\bsoles?\\b|julienne|\\blotte\\b|\\braie\\b/')
rep('/merguez|saucisse|kefta|boulette|chipolata|foie|rognon/', '/merguez|saucisse|kefta|boulette|chipolata|\\bfoie\\b|rognon/')
rep('/herbe de provence|origan|thym|romarin|laurier|aneth sec|sumac|muscade|piment|epice|cardamome|girofle|safran|fenugrec|badiane|anis|zaatar',
    '/herbe de provence|origan|\\bthym\\b|romarin|laurier|aneth sec|sumac|muscade|piment|epice|cardamome|girofle|safran|fenugrec|badiane|\\banis\\b|zaatar')
rep('/pousse|cresson|mache|endive|asperge|artichaut|petit poi|blette|panais|topinambour|edamame|mais frais|chou kale|kale|chou rave|rutabaga|celeri rave/',
    '/pousse|cresson|\\bmache\\b|endive|asperge|artichaut|petit poi|blette|panai|topinambour|edamame|chou kale|\\bkale\\b|chou rave|rutabaga|celeri rave/')
rep('/melon|pasteque|kiwi|ananas|poire|peche|nectarine|prune|abricot|raisin frais|grenade|papaye|fruit de la passion|figue fraiche/',
    '/melon|pasteque|kiwi|anana|\\bpoires?\\b|\\bpeches?\\b|nectarine|\\bprunes?\\b|abricot|raisin frais|grenade|papaye|fruit de la passion|figue fraiche/')
rep('/citron vert|lime/', '/citron vert|\\blimes?\\b/')
rep('/sauce|harissa|pesto|ketchup|mayonnaise|tapenade|miso|nuoc|worcester/', '/sauce|harissa|pesto|ketchup|mayonnaise|tapenade|\\bmiso\\b|nuoc|worcester/')
rep('/chapelure|fecule|maizena|amidon|bicarbonate|cacao|chocolat|compote|creme de marron|biscuit|cracker|galette de riz|galette de mais|tapioca|agar/',
    '/chapelure|fecule|maizena|amidon|bicarbonate|cacao|chocolat|compote|creme de marron|biscuit|cracker|galette de riz|galette de mais|tapioca|\\bagar\\b/')
open(p, 'w', encoding='utf-8', newline='').write(s)
print('boundaries applied')
