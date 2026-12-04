# Billets numériques — Mariage civil d'Alida & Arnaud

Application web mobile-first de billets pour le **mariage civil du vendredi 25 décembre 2026, salle Le Kevazingo (Akanda)**.

Le parcours :

1. Les mariés créent, dans `/admin` > Liens, un **lien d'invitation personnel** par invité et l'envoient sur WhatsApp. Chaque lien ne sert qu'à **une seule** inscription : transféré après usage, il ne donne accès ni au formulaire ni au billet.
2. L'invité découvre l'invitation (compte à rebours, carte, itinéraire, dress code) et confirme sa présence (nom, téléphone, petit mot). Il ne choisit pas le nombre de places.
3. Sa réservation est **en attente** : son billet n'a pas encore de QR code.
4. Les mariés lui attribuent une **table** et le **nombre de places** (1 ou 2), puis valident. Un bouton ouvre WhatsApp sur le numéro de l'invité avec le message de confirmation prêt (table, places, programme, lien du billet).
5. L'invité ouvre son billet : QR code, table et places, téléchargeable en image.

Le jour J, les hôtesses scannent les QR codes. Les mariés suivent tout depuis un tableau de bord.

| Page | Pour qui | Contenu |
|---|---|---|
| `/` | Tous | Invitation, compte à rebours, lieu + itinéraire, dress code, agenda (sans formulaire) |
| `/i/<code>` | Invités | Lien d'invitation personnel : l'invitation + le formulaire, utilisable une fois |
| `/billet/<jeton>` | Invités | Billet + QR code, téléchargement PNG, partage WhatsApp |
| `/retrouver` | Invités | Billet perdu : contacter les mariés sur WhatsApp (pas de recherche par numéro) |
| `/scan` | Hôtesses (PIN) | Scanner caméra, arrivées partielles, recherche manuelle, mode hors ligne |
| `/admin` | Mariés (PIN) | Statistiques, liens d'invitation, validation des billets (table, places), messages, réglages, export CSV |

**Stack** : React, Vite, TypeScript et Tailwind CSS. La base est **Neon** (Postgres). L'API est une fonction serverless **Vercel** (`/api/rpc`).

---

## 1. Démarrer en local

Prérequis : Node.js 20 ou plus récent.

```bash
npm install
npm run dev:demo   # base de DÉMO en mémoire (aucune donnée réelle touchée)
# ou
npm run dev        # utilise la vraie base Neon définie dans .env.local
```

Ouvrez ensuite http://localhost:5173. En mode démo, le PIN admin est **999999** ; les hôtesses de démo ont les codes **111111** (Sandrine, code personnel) et **222222** (Hôtesse 2, code provisoire : elle choisit le sien à la connexion). Quelques invités fictifs sont déjà créés.

> Le nom du dossier contient un « & ». Sous Windows, cela casse les raccourcis `npx`. Les scripts `npm run …` sont prévus pour fonctionner malgré tout.

Autres commandes :

| Commande | Rôle |
|---|---|
| `npm run build` | Vérification TypeScript + build de production |
| `npm run test:db` | 190 tests automatiques de la base (sécurité, capacité, scans…) |
| `npm run db:migrate` | Applique les migrations SQL sur Neon |
| `npm run db:pins -- 654321` | Définit le PIN admin (les codes des hôtesses se créent dans l'espace des mariés) |

---

## 2. Personnaliser l'invitation : `src/config/wedding.ts`

**Tout ce qui est modifiable est dans ce seul fichier :**

- les noms des mariés ;
- la date et l'heure ;
- le lieu et ses coordonnées GPS ;
- le dress code (couleurs et texte) ;
- les textes du faire-part ;
- les couleurs du thème.

⚠️ Plusieurs valeurs sont **provisoires** et marquées « À CONFIRMER » dans le fichier :

**Programme de la journée** (`program` dans `wedding.ts`) :

| Heure | Moment | Lieu |
|---|---|---|
| 15 h | Cérémonie civile | État civil d'Angondjé (Angondjé Château, route du Cap Caravane), Akanda |
| à partir de 19 h | Soirée, **billet contrôlé à l'entrée** | Salle Le Kevazingo (à côté du Stade), Akanda |

Le compte à rebours vise la cérémonie de 15 h. Le moment marqué `ticketEntry: true` (la soirée) est celui où les hôtesses scannent les billets. Le bouton « Ajouter à mon agenda » crée les deux événements.

| Valeur | Provisoire | Où |
|---|---|---|
| Coordonnées GPS de l'état civil d'Angondjé | aucune : recherche par nom | `program[0].place.latitude` / `longitude` |
| Coordonnées GPS de la salle Le Kevazingo | aucune : recherche par nom | `program[1].place.latitude` / `longitude` |
| Couleurs du dress code | Bleu roi, or, jaune (reprises du faire-part) | `dressCode.colors` |
| Date limite d'inscription | 20/12/2026 à 23h59 | réglable dans `/admin` > Réglages |

**Coordonnées GPS précises.** Dans Google Maps, faites un appui long sur le lieu, puis copiez les chiffres « lat, lng ». Collez-les dans `latitude` et `longitude` du lieu concerné. La carte et le bouton « Itinéraire » les utiliseront automatiquement.

**Capacité.** Elle est fixée à **300 personnes**, avec **1 ou 2 places par billet**. Ces valeurs sont stockées dans la base et se modifient depuis `/admin` > Réglages. Ce sont elles qui font foi.

### Remplacer le visuel

Les images sont dans `public/design/` :

La charte graphique reprend le **« save the date »** : cadre doré, fleurs bleues et jaunes, prénoms en calligraphie, photo des mariés. Le faire-part est recomposé en HTML pour rester net et lisible sur téléphone.

| Fichier | Usage |
|---|---|
| `couple.webp` | Photo des futurs mariés (invitation + billet) |
| `logo.webp` | Monogramme A & A |
| `rings.webp` | Alliances (fond transparent) |
| `flowers-top.webp` / `flowers-bottom.webp` | Fleurs des coins du cadre (fond transparent) |
| `og.jpg` | Aperçu WhatsApp, 1200 × 630 px : photo, prénoms, « Mariage civil 25.12.2026 » |

Les visuels sources (save the date et faire-part d'origine) sont rangés dans `design-src/`. Ce dossier n'est pas publié en ligne.

Seule la **cérémonie civile** est présentée : les informations du coutumier (23.12, Nkoltang) ont été volontairement retirées. Les textes du faire-part et les **contacts des mariés** (numéros cliquables) se modifient dans `wedding.ts` > `texts` et `contacts`.

Pour changer la photo, remplacez `couple.webp` en gardant le même nom. Prenez une image d'environ 800 px de large, sur fond blanc ou clair, de moins de 200 Ko.

---

## 3. Base de données Neon

### Sécurité

- Le navigateur **ne parle jamais directement à la base**. Il appelle `POST /api/rpc/<fonction>` ([api/rpc/[fn].ts](api/rpc/[fn].ts)).
- Cette API n'accepte qu'une **liste blanche de fonctions**, avec des arguments typés ([api/_lib/rpc.ts](api/_lib/rpc.ts)).
- La chaîne de connexion `DATABASE_URL` reste côté serveur.
- Toute la logique est dans des **fonctions SQL** ([db/migrations](db/migrations)) :
  - capacité et unicité du téléphone vérifiées **dans la transaction** ;
  - PIN hachés en bcrypt (pgcrypto) ;
  - sessions à durée limitée ;
  - validation d'entrée **atomique** (deux hôtesses ne peuvent pas faire entrer plus de personnes que prévu) ;
  - limitation anti-abus.
- RLS est activée sur toutes les tables, et tous les droits sont retirés aux rôles `anon` et `authenticated`.
- Le QR code ne contient que l'URL `/billet/<jeton>?ref=<référence>`. Le jeton fait 192 bits d'aléatoire, et le nom n'y figure jamais.
- **Accès au scanner limité au jour J** (onglet Hôtesses) : par défaut, les hôtesses ne peuvent se connecter que du 25/12 06:00 au 26/12 12:00 (colonnes `scanner_from` / `scanner_to` de `settings`). Hors de cette fenêtre, les codes ne sont même pas vérifiés et les sessions hôtesses sont refusées. Les mariés peuvent l'ouvrir pour des essais (« Ouvert ») ou le fermer.
- Les hôtesses ne reçoivent que les **4 derniers chiffres** des numéros de téléphone (la recherche par numéro est faite par le serveur). À la déconnexion, la liste locale des invités est effacée du téléphone.
- Anti force brute : 10 codes faux / 15 min par adresse IP, et 100 / heure au total **par rôle** (une attaque sur les codes hôtesses ne bloque pas les mariés). Pas de recherche de billet par numéro de téléphone : connaître le numéro d’un invité ne permet pas d’afficher son billet.
- L'API n'accepte que du JSON (un formulaire d'un autre site ne peut pas l'appeler) et identifie le client par l'IP posée par Vercel (non falsifiable).
- En-têtes HTTP ([vercel.json](vercel.json)) : CSP stricte (scripts du site uniquement), HSTS, interdiction d'affichage dans un cadre, `noindex` et aucun Referer sur les billets, l'admin et le scanner.

### Mise en place (déjà faite sur votre base)

1. Mettez la chaîne de connexion Neon dans `.env.local` (`DATABASE_URL=…`, voir `.env.example`).
2. Appliquez les migrations : `npm run db:migrate`.
3. **Définissez le PIN admin** (6 à 12 chiffres) : `npm run db:pins -- <PIN_ADMIN>`. Le changer déconnecte les appareils des mariés.
4. **Créez les codes des hôtesses** : espace des mariés, onglet « Hôtesses », bouton « Générer un code » pour chacune (10 profils). Ce code est **provisoire** : à sa première connexion, l'hôtesse doit choisir son propre code à 6 chiffres. Chaque code est unique, n'est affiché qu'une fois, et seul son hachage est conservé.

> 🔐 **Important** : le mot de passe de la base a circulé en clair (dans une conversation). Réinitialisez-le dans Neon, puis mettez à jour `.env.local` et la variable `DATABASE_URL` sur Vercel. Le chemin dans Neon : Branches > main > Roles > `neondb_owner` > Reset password.

---

## 4. Déployer sur Vercel

1. Poussez le projet sur GitHub, puis importez-le dans Vercel. Le framework **Vite** est détecté automatiquement.
2. Dans **Settings > Environment Variables**, ajoutez :

   | Variable | Valeur |
   |---|---|
   | `DATABASE_URL` | La chaîne de connexion Neon (avec `-pooler` et `sslmode=require`) |
   | `VITE_SITE_URL` | L'URL finale, ex. `https://alida-arnaud.vercel.app` (sans `/` final) |

3. Déployez. HTTPS est fourni par Vercel, ce qui est **indispensable pour la caméra du scanner**.
4. Vérifiez sur l'URL de production :
   - la page s'affiche ;
   - un lien de test créé dans `/admin` > Liens permet une inscription, puis affiche « déjà utilisé » (supprimez l'invité de test ensuite) ;
   - `/scan` accepte le PIN.
5. **Testez l'aperçu WhatsApp** : envoyez-vous le lien. L'image `og.jpg` et le titre doivent apparaître. Si l'aperçu est vide, vérifiez `VITE_SITE_URL`, puis redéployez.

Les fichiers [vercel.json](vercel.json) gèrent :

- les routes de l'application ;
- le cache longue durée des fichiers JS et CSS ;
- l'autorisation de la caméra.

---

## 5. Le jour J : guide des hôtesses

**Avant la soirée (la veille ou une heure avant)**

1. Ouvrez `https://<site>/scan` dans **Chrome (Android)** ou **Safari (iPhone)**. N'utilisez pas le navigateur intégré à WhatsApp.
2. Saisissez votre code. La première fois, c'est le code provisoire donné par les mariés : le scanner vous demande alors de choisir votre propre code à 6 chiffres (deux fois), que vous utiliserez ensuite. Les codes trop simples (123456, 000000…) sont refusés. Votre nom s'affiche en haut de l'écran : chaque entrée que vous validez est enregistrée à votre nom. La session reste ouverte toute la soirée, pendant 18 h.
3. Touchez **« Démarrer le scanner »** et autorisez la caméra.
4. Restez quelques secondes connecté à internet : la liste des billets se télécharge dans le téléphone, ce qui permet de scanner même sans réseau.
5. Chargez le téléphone à 100 % et prévoyez une batterie externe. L'écran reste allumé pendant le scan.

**À l'entrée**

1. Visez le QR code de l'invité. Un bip et une vibration confirment la lecture.
2. Lisez l'écran :
   - 🟢 **BILLET VALIDE** : nom et nombre de personnes. Si 2 places, choisissez **combien entrent maintenant** (1 ou 2), puis **« Valider l'entrée »**.
   - 🟠 **DÉJÀ SCANNÉ** : le billet a déjà servi. L'écran montre combien sont entrés et à quelle heure. S'il reste une place, par exemple pour un conjoint arrivé plus tard, vous pouvez la valider.
   - 🔴 **BILLET INVALIDE** : le QR code n'est pas un billet de ce mariage. Orientez la personne vers les mariés ou un responsable.
3. Pas de QR code (téléphone déchargé, écran cassé) ? Touchez **« Recherche manuelle »**, tapez le nom ou 4 chiffres du téléphone, puis touchez l'invité.

**Réseau**

- Le badge en haut indique **En ligne** ou **Hors ligne**.
- Hors ligne, les scans sont vérifiés sur la liste du téléphone et les entrées sont **mises en attente** (« X en attente de synchro »). Elles sont envoyées automatiquement au retour du réseau.
- Plusieurs hôtesses peuvent scanner en même temps. En ligne, une même place ne peut jamais être validée deux fois.

Les compteurs « entrés / réservés » sont affichés en haut de l'écran du scanner.

---

## 6. Tableau de bord des mariés (`/admin`)

- **Statistiques** : inscriptions (uniques / doubles), places réservées, capacité restante, personnes arrivées. Rafraîchissement toutes les 30 s.
- **Liens** : créer un lien d'invitation par invité (« Pour qui ? »), l'envoyer par WhatsApp, le partager ou le copier ; voir qui a utilisé quel lien ; supprimer un lien encore libre.
- **Remplissage** : en haut du tableau de bord, une barre « Réservations » (places réservées sur la capacité de la salle) et une barre « Salle le jour J » (personnes arrivées sur places réservées). L'écran des hôtesses a la même barre sous ses compteurs.
- **Hôtesses** : 10 profils, chacun avec son propre code PIN. Les mariés génèrent un code provisoire (affiché une seule fois) ; à sa première connexion l'hôtesse le remplace par un code à elle, que les mariés ne connaissent pas. Aucun accès au scanner tant que ce n'est pas fait. Tous les codes sont uniquement hachés en base. Les profils sont renommables. Chaque entrée validée enregistre en base l'hôtesse qui a scanné (table `checkins`, colonnes `hostess_id` et `staff_role`) ; la fiche d'un invité montre l'historique « 1 entrée le … · scanné par … », l'onglet Hôtesses le nombre de personnes entrées par chacune, et l'export CSV une colonne « Scanné par ». Générer un nouveau code ou le retirer déconnecte le téléphone de l'hôtesse.
- **Numéro de billet** : chaque billet a une référence lisible (`AA-001`, `AA-002`…, dans l'ordre d'inscription). Elle est affichée sous le QR code, inscrite dans le QR code (`…/billet/<jeton>?ref=AA-001`) et vérifiée au scan : un QR code dont la référence ne correspond pas au billet est refusé. Les hôtesses et les mariés peuvent chercher un invité par sa référence. Les anciens QR codes (sans référence) restent valables.
- **Tables** : plan de salle de 30 tables de 10 places (réglable dans `src/config/wedding.ts`, `rsvp.tables` et `rsvp.seatsPerTable`). Chaque table a sa jauge, ses places libres et ses invités ; toucher une table affiche ses invités dans la liste. Le serveur refuse aussi tout placement au-delà de la capacité de la table, même si les deux mariés valident en même temps (réglage `seats_per_table` de la table `settings`, 10 par défaut ; garder la même valeur que `rsvp.seatsPerTable`).
- **Invités** : bandeau « N réservations à valider ». Ouvrir une réservation, choisir le nombre de places puis la table : chaque table affiche ses places encore libres, et une table sans assez de place pour le billet ne peut pas être choisie. Puis **Valider le billet** (une table est obligatoire). L'écran suivant ouvre WhatsApp avec le message de confirmation, ou le copie pour un SMS. Aussi : recherche (nom, table, téléphone), tri par table, ajout manuel (billet validé d'office), modification, « Renvoyer le billet sur WhatsApp », suppression.
- **Messages** : les mots laissés par les invités.
- **Réglages** : ouvrir / fermer les inscriptions, capacité, places max par billet, date limite.
- **Export CSV** : compatible Excel (accents et séparateur `;`), avec le lien du billet de chaque invité.

---

## 7. Checklist de test

✅ = vérifié automatiquement (tests SQL `npm run test:db` ou navigateur à 360 px sur la base de démo). 📱 = **à faire sur de vrais téléphones** après le déploiement.

| Test | Résultat |
|---|---|
| Inscription uniquement par lien personnel ; lien utilisé ou inconnu → aucun formulaire ni billet | ✅ |
| Inscription → félicitations, billet « en attente » sans QR code | ✅ |
| Admin : validation (table obligatoire, 1 ou 2 places) → QR code actif, message WhatsApp prêt | ✅ |
| Billet en attente scanné → « Billet non validé », entrée refusée (aussi hors ligne) | ✅ |
| Doublon de téléphone, même écrit autrement (`074…` / `+241 74…`) → « Ce numéro est déjà inscrit » | ✅ |
| Capacité atteinte (globale, ou « il ne reste qu'1 place ») | ✅ |
| Inscriptions fermées / date limite dépassée | ✅ |
| Honeypot anti-robot, limitation des envois, téléphone invalide | ✅ |
| Billet : QR code, téléchargement PNG haute résolution (≈ 940 × 2140 px) | ✅ (Chrome) |
| Téléchargement du billet sur **Android** et **iPhone** (aperçu + appui long / partage) | 📱 |
| Scan valide / double scan / billet invalide | ✅ (via recherche manuelle et tests SQL) |
| Scan réel par la **caméra arrière** (Android + iPhone) | 📱 |
| Arrivée partielle (1 sur 2, puis la 2ᵉ plus tard) | ✅ |
| Recherche manuelle par nom et par téléphone | ✅ |
| Deux scanners en simultané sur le même billet → une seule entrée | ✅ |
| Mode hors ligne : validation en file d'attente, puis synchro au retour du réseau | ✅ |
| PIN incorrect, PIN hôtesse refusé sur `/admin`, force brute bloquée | ✅ |
| Admin : fermeture, capacité, modification, suppression, export CSV | ✅ |
| Aucune table lisible directement, fonctions internes inaccessibles | ✅ |
| Base Neon réelle : statut, inscription, doublon, billet, refus sans session | ✅ (puis données de test supprimées) |
| Aperçu WhatsApp du lien (Open Graph) | 📱 après déploiement |
| Parcours complet sur la vraie URL Vercel (HTTPS) | 📱 après déploiement |

---

## 8. Structure du code

```
api/                    Fonction serverless Vercel (passerelle RPC → Neon)
db/migrations/          Schéma, sécurité et fonctions SQL
db/set-pins.sql         Alternative SQL pour définir les PIN
scripts/                migrate, set-pins, base de démo (PGlite), tests SQL
public/design/          Visuels
src/config/wedding.ts   ← la configuration du mariage
src/lib/                API, téléphone (+241), agenda .ics, cartes, CSV, dates
src/features/invitation Page d'accueil (faire-part, compte à rebours, lieu, dress code)
src/features/rsvp       Inscription, billet perdu
src/features/ticket     Billet + export PNG
src/features/scan       Scanner, résultats, recherche, mode hors ligne (IndexedDB)
src/features/admin      Tableau de bord
```
