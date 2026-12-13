# Builds public/shiritori/words.json from onchou nouns and the Flash_Card_App noun deck.
# Usage: python scripts/build-shiritori-words.py public/onchou/data/words.json ../Flash_Card_App/data/noun.csv public/shiritori/words.json
import csv, json, sys, re
onchou_path, noun_csv, out = sys.argv[1], sys.argv[2], sys.argv[3]
HIRA = re.compile(r'^[ぁ-ゖー]+$')
words = {}
with open(noun_csv, encoding='utf-8') as f:
    for row in csv.DictReader(f):
        r = (row.get('Reading') or '').strip()
        if HIRA.match(r) and len(r) >= 2:
            words[r] = {'w': row['Kanji'].strip(), 'r': r, 'm': (row.get('Meaning') or '').strip()}
for e in json.load(open(onchou_path, encoding='utf-8')):
    r = e.get('reading', '')
    if e.get('wordClass') != 'noun' or not HIRA.match(r) or len(r) < 2 or r in words:
        continue
    w = e['word']
    if re.search(r'[０-９0-9]', w):
        continue
    words[r] = {'w': w, 'r': r}
lst = sorted(words.values(), key=lambda x: x['r'])
json.dump(lst, open(out, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
print(len(lst), sum(1 for x in lst if 'm' in x), sum(1 for x in lst if x['r'].endswith('ん')))
