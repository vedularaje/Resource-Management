# Blue5Green Active Engineering Resource Management

Active engineering roster, 16-month utilization matrix, project repository, and Salesforce certifications portal.

## Running Locally

```bash
npm install
npm start
```

Open `http://localhost:3000`.

## Updating Data from Excel

Place the updated resource workbook at `data/B5G_Resource_Management_FY2026_V8.xlsx` (or pass a path as an argument) and regenerate `data/app-data.json`:

```bash
npm run extract
# or: node extract-v2.js path/to/workbook.xlsx
```

## Sharing via VS Code Port Forwarding

1. Run `npm start` inside VS Code terminal.
2. Open the **Ports** tab (`Ctrl+Shift+P` -> `Ports: Focus on Ports View`).
3. Forward port `3000`, set **Port Visibility** (`Private to Organization` or `Public`), and copy the forwarded URL.
