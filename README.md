# Finances A&J

L'app de finances du couple : saisie rapide des dépenses, dépenses fixes automatiques, comptes et livrets, enveloppes d'épargne, budgets et analyse.

- `index.html` : l'app (une seule page, installable sur l'écran d'accueil du téléphone).
- `apps-script/Code.gs` : le petit serveur Google Apps Script qui lit et écrit le fichier `donnees.json` sur Google Drive. La clé secrète n'est jamais dans ce dépôt.
- Aucune donnée personnelle n'est stockée ici : tout est dans le Google Drive de Johann.

Claude dépose ses mises à jour (rapprochement des relevés, questions, conseils) sous forme de fichiers `claude-*.json` dans le dossier Drive ; le serveur les applique au prochain chargement de l'app.
