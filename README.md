# Climate Planner AI

This project now uses a real OpenAI-backed assistant through a local Node server.

## Run it

In PowerShell:

```powershell
$env:OPENAI_API_KEY="your_api_key_here"
node server.js
```

Then open [http://127.0.0.1:3000](http://127.0.0.1:3000).

## Notes

- Keep the API key on the server only. Do not paste it into the browser code.
- The assistant uses live Open-Meteo and air-quality readings from the monitored locations and sends that context to the model.
