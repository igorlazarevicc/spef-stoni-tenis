# Žreb

Offline aplikacija za nasumično uparivanje igrača i vođenje turnira u stonom tenisu.

## Pokretanje

Otvori `Zreb.html` duplim klikom. Nije potrebna instalacija, internet ni nalog.
Preporučen je Chrome ili Edge.

- Fajl drži na stalnom mestu i uvek ga otvaraj u istom browseru, jer se turniri čuvaju u tom browseru.
- Brisanje podataka browsera briše i turnire. Pre toga na početnoj strani izaberi „Sačuvaj rezervnu kopiju“.
- Na drugi računar prenesi `Zreb.html` i rezervnu kopiju, pa tamo izaberi „Uvezi rezervnu kopiju“.

## Vođenje turnira

1. **Novi turnir**, pa upiši imena ili izaberi „Nalepi spisak“.
2. Desno podesi format i broj stolova. Rečenica iznad dugmeta kaže koliko će biti mečeva i koliko traje.
3. **Izvuci parove**. Dok nema rezultata možeš da izvučeš ponovo ili da izabereš „Zameni igrače“.
4. Kada se meč završi, izaberi ime pobednika. Sledeći meč automatski dobija sto.
5. Kada su svi mečevi gotovi, izvuci sledeću rundu.

| Situacija | Šta uraditi |
|---|---|
| Pogrešan rezultat | „Poništi“ ili Ctrl+Z odmah; kasnije izaberi završeni meč i ispravi ga |
| Igrač kasni | Dodaj ga u kartici Igrači i izaberi kako ulazi |
| Igrač odustaje | Izaberi ga u kartici Igrači, pa „Igrač odustaje“ |
| Protivnik nije došao | Tri tačke na meču: „Pomeri na kraj reda“ ili predaja |
| Projektor | „Prikaz za salu“, „Nov prozor“, pa „Ceo ekran“ |
| PDF | Tok turnira, „Štampaj ili sačuvaj PDF“, pa kao štampač izaberi „Sačuvaj kao PDF“ |

## Pravila raspodele

- Svaki igrač je u rundi u tačno jednom paru ili je slobodan. Mešanje je Fisher–Yates sa kriptografskim generatorom.
- **Eliminacija, slobodni samo u prvoj rundi:** broj igrača se dopunjava do 4, 8, 16, 32…, pa kasnije nema slobodnih.
- **Eliminacija, najviše jedan po rundi:** jedan je slobodan samo kada je broj igrača u rundi neparan.
- **Svi igraju:** parovi se ponavljaju samo kada je to neizbežno, a slobodna runda se deli ravnomerno.
- Svako izvlačenje i ručna izmena ostaju zapisani u „Istoriji žreba“.

## Razvoj

```
npm install
npm run dev      # razvoj
npm test         # testovi pravila, čuvanja i izvoza
npm run build    # dist/index.html, to je ceo Zreb.html
```

```
src/core/     pravila bez UI-ja: žreb, runde, stolovi, plasman, imena
src/data/     IndexedDB, rezervna kopija
src/export/   CSV
src/ui/       ekrani, štampa, animacije, stil
src/state.ts  otvoren turnir, čuvanje, poništavanje
tests/        testovi
```

Nov format turnira: dodaj vrednost u `Format` (`types.ts`), način izvlačenja u `makeRound` (`tournament.ts`)
i redosled u `standings.ts`.

## Postavljanje na web

`Zreb.html` može da se otpremi na server kao običan fajl, npr. u folder `/zreb/` pod imenom `index.html`.
Baza i PHP nisu potrebni. U Joomli može da se otvori kao link iz menija ili kroz iframe na istom domenu.
Podaci i dalje ostaju u browseru onoga ko vodi turnir, pa posetioci na svojim uređajima ne vide taj turnir.

Boje, zaobljenja i fontovi (Poppins i Inter) prate spef.elfak.ni.ac.rs, a nalaze se na vrhu `src/ui/styles.css`.
Fontovi su ugrađeni pod licencom SIL Open Font License 1.1 (`FONT-LICENCA.txt`).
