# Apple Shortcuts setup

Two Shortcuts send data to the API. Each needs an API key: in the dashboard go to Settings → API keys for
Shortcuts → Create key (or on the iPhone, More → Settings → Shortcuts → New key). Make one key that can send bank
messages (`ingest:sms`) and one that can add transactions (`transactions:write`). From a terminal, this does the same:

```sh
cd dashboard && npm run apikey -- "Bank SMS Shortcut" ingest:sms
```

Copy the key (it starts with `lk_live_`); it is shown only once. Below, `https://YOUR-APP` is your
dashboard address, for example `https://life.yourdomain.dev`.

## 1. Bank SMS (automatic)

Every bank message becomes a transaction, or waits in the review inbox.

1. Open **Shortcuts > Automation > New Automation > Message**.
2. **Sender**: choose your bank's sender (CIB, NBE …). Add one automation per bank, or leave the sender
   empty and let the server ignore senders that are not linked to a bank.
3. **Run Immediately** (not "Run After Confirmation"), and turn off **Notify When Run**.
4. Action: **Get Contents of URL**
   - URL: `https://YOUR-APP/api/v1/ingest/sms`
   - Method: **POST**
   - Headers: `X-Api-Key` = your key, `Content-Type` = `application/json`
   - Request Body: **JSON** with
     - `sender` (Text) = *Shortcut Input > Sender*
     - `body` (Text) = *Shortcut Input > Content*

The answer tells you what happened: `parsed` (saved as a transaction), `needs_review`, `ignored` (an
Ignore rule matched, e.g. an OTP; the text is not stored) or `duplicate` (already received).

The sender names you add under **Banks and accounts** must match the names in Messages. Case and
dashes do not matter: `CIB-EG` and `cibeg` are the same.

## 2. Log cash expense (by voice)

1. New Shortcut named "Log cash expense".
2. **Dictate Text** (prompt: "How much?") → set variable `amount`.
3. **Dictate Text** (prompt: "What for?") → set variable `note`.
4. **Get Contents of URL**
   - URL: `https://YOUR-APP/api/v1/transactions/quick`
   - Method: **POST**, headers as above
   - Request Body: **JSON** with `amount` (Text) = `amount`, `note` (Text) = `note`
5. Optional: **Show Notification** "Saved".

Say "Hey Siri, log cash expense". The amount can be "65" or "1,250.50"; it goes to your Cash account.
