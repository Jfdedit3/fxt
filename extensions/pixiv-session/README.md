# Fxt – Pixiv local (expérimental)

Extension Manifest V3 pour Chrome et Edge. Elle consulte, sur action explicite, le catalogue renvoyé par Pixiv dans un onglet du site officiel. Elle ne modifie pas les restrictions de consultation, ne lit pas les cookies et n'envoie aucune donnée à Fxt/Vercel. Les liens ouvrent les œuvres sur Pixiv.

## Installation
1. Télécharger le dépôt et extraire l'archive.
2. Ouvrir chrome://extensions (Chrome) ou edge://extensions (Edge).
3. Activer le mode développeur, puis Charger l'extension non empaquetée.
4. Sélectionner le dossier extensions/pixiv-session, pas la racine du dépôt.
5. Ouvrir Pixiv et se connecter directement sur le site officiel. Garder cet onglet ouvert.
6. Sur un profil Fxt ou Pixiv, cliquer sur l'extension et sur Consulter le catalogue. Le champ ID est rempli automatiquement pour un profil reconnu ; il peut être saisi à la main.

## Sécurité et limites
- Aucune permission cookies, aucun mot de passe, aucun jeton ni stockage de session.
- La session persistante est gérée uniquement par Pixiv. Si elle expire, se reconnecter sur Pixiv. Une liste filtrée ne prouve pas une déconnexion.
- Les identifiants des œuvres et catégories sont conservés seulement en mémoire dans la fenêtre de l'extension. Aucune image ni donnée privée n'est relayée vers le serveur Fxt.
- Les résultats restent dans la fenêtre de l'extension. L'interface web Fxt et ses aperçus publics ne changent pas.
- Effacer l'aperçu ne déconnecte pas Pixiv. Pour révoquer la session, se déconnecter sur le site officiel.
- Pas de publication sur le Chrome Web Store ; installer localement. À vérifier sur Chrome/Edge avec une session réelle.

Tests de logique : `node --test extensions/pixiv-session/catalog.test.mjs`.

## Version 0.2.0 — intégration dans Fxt
Mettre à jour le dossier de l’extension, puis cliquer sur Actualiser dans chrome://extensions et accepter la permission Fxt. Ouvrir un onglet Pixiv dans la même fenêtre. Sur un profil ou une œuvre Fxt, le panneau Pixiv local s’affiche dans la page. Cliquer sur Charger depuis Pixiv ; l’option automatique mémorise uniquement un booléen dans l’extension. Les réponses et identifiants restent dans le cadre d’origine extension, sans messages vers le site. Les liens ouvrent Pixiv. Aucun transfert de cookie, de catalogue ou d’image vers Vercel. Le site conserve sa galerie publique. Les pages qui redirigent avant leur affichage ne présentent pas ce panneau. L’ancienne fenêtre de l’extension reste disponible.
