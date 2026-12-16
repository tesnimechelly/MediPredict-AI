# BreastCare AI

Notebook -> modèle `.pkl` -> API FastAPI (MySQL via XAMPP + comptes) -> interface web.

## Lancer (Windows)
1. XAMPP Control Panel : bouton **Start** sur **MySQL** (Apache n'est pas nécessaire).
2. Terminal :
```
cd C:\Users\Asus\Desktop\MediPredict-AI\backend
venv\Scripts\activate
pip install -r requirements.txt
uvicorn main:app --reload
```
3. Ouvrir http://127.0.0.1:8000

La base `breastcare` et ses tables (users, sessions, analyses) sont créées automatiquement.
Voir les données : http://localhost/phpmyadmin (Apache démarré) -> base `breastcare`.

## Réglages MySQL (valeurs par défaut de XAMPP)
Variables d'environnement facultatives : BC_DB_HOST=127.0.0.1, BC_DB_PORT=3306,
BC_DB_USER=root, BC_DB_PASSWORD=(vide), BC_DB_NAME=breastcare.
