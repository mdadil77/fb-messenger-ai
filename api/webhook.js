module.exports = async (req, res) => {
  // 1. Meta Webhook Verification (GET request)
  if (req.method === "GET") {
    const mode = req.query["hub.mode"];
    const token = req.query["hub.verify_token"];
    const challenge = req.query["hub.challenge"];

    if (mode === "subscribe" && token === process.env.VERIFY_TOKEN) {
      return res.status(200).send(challenge);
    }
    return res.status(403).send("Forbidden");
  }

  // 2. Handle Incoming Messenger Messages (POST request)
  if (req.method === "POST") {
    const body = req.body;

    if (body.object === "page") {
      for (const entry of body.entry || []) {
        const event = entry.messaging?.[0];

        // Ignore empty events, attachments without text, or the bot's own echoes
        if (!event || !event.message || !event.message.text || event.message.is_echo) {
          continue;
        }

        const senderId = event.sender.id;
        const userMessage = event.message.text;

        try {
          const aiReply = await getGeminiReply(userMessage);
          await sendMessengerReply(senderId, aiReply);
        } catch (err) {
          console.error("Bot error:", err);
        }
      }
      return res.status(200).send("EVENT_RECEIVED");
    }
    return res.status(404).send("Not Found");
  }

  return res.status(405).send("Method Not Allowed");
};

// Call Gemini API (gemini-3.5-flash-lite)
async function getGeminiReply(userMessage) {
  const prompt = `You are a polite Indian online store assistant. Never mention Meesho.
Rules:
- Reply in natural, polite Hinglish (Hindi written in English letters, e.g., "Ji haan, available hai!").
- Free home delivery across India in 5-7 days. No local pickup.
- Cash on Delivery (COD) is available. 7-day easy return for damaged/wrong items.
- Keep replies short (1-3 sentences).
- If the buyer wants to order, ask for: Full Name, Complete Address with Landmark, Pincode, and Mobile Number.

Buyer's message: "${userMessage}"`;

  const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=${process.env.GEMINI_API_KEY}`;

  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      contents: [{ parts: [{ text: prompt }] }],
    }),
  });

  const data = await response.json();
  return (
    data.candidates?.[0]?.content?.parts?.[0]?.text?.trim() ||
    "Ji, thodi der mein reply karta hoon!"
  );
}

// Send reply back via Meta Messenger Send API (v27.0)
async function sendMessengerReply(recipientId, text) {
  const url = `https://graph.facebook.com/v27.0/me/messages?access_token=${process.env.PAGE_ACCESS_TOKEN}`;

  await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      recipient: { id: recipientId },
      messaging_type: "RESPONSE",
      message: { text },
    }),
  });
}
