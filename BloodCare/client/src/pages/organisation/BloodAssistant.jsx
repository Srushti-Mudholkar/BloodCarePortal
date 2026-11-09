import React, { useState } from "react";
import Layout from "../../components/Layout.jsx";
import API from "../../utils/axios.js";

// Blood Availability Assistant — asks the backend a natural-language question
// (e.g. "Do you have O+ available?") and shows the answer.
// Calls: POST /api/v1/inventory/assistant  { question }
const BloodAssistant = () => {
  const [question, setQuestion] = useState("");
  const [messages, setMessages] = useState([]); // { role: "user" | "assistant", text }
  const [loading, setLoading] = useState(false);

  const suggestions = [
    "Do you have O+ available?",
    "What is low?",
    "Show all stock",
  ];

  const ask = async (q) => {
    const text = (q ?? question).trim();
    if (!text) return;

    // show the user's question immediately
    setMessages((prev) => [...prev, { role: "user", text }]);
    setQuestion("");
    setLoading(true);

    try {
      const res = await API.post("/inventory/assistant", { question: text });
      const answer = res.data?.answer || "Sorry, I couldn't understand that.";
      setMessages((prev) => [...prev, { role: "assistant", text: answer }]);
    } catch (e) {
      setMessages((prev) => [
        ...prev,
        { role: "assistant", text: "Something went wrong. Please try again." },
      ]);
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    ask();
  };

  return (
    <Layout>
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-gray-800">Blood Availability Assistant</h1>
        <p className="text-gray-500">Ask about blood stock in plain language</p>
      </div>

      {/* Suggestion chips */}
      <div className="flex flex-wrap gap-2 mb-4">
        {suggestions.map((s) => (
          <button
            key={s}
            onClick={() => ask(s)}
            disabled={loading}
            className="px-3 py-1.5 text-sm rounded-full bg-gray-100 text-gray-700 hover:bg-gray-200 disabled:opacity-50"
          >
            {s}
          </button>
        ))}
      </div>

      {/* Conversation */}
      <div className="bg-white border border-gray-100 rounded-xl shadow-sm p-4 mb-4 min-h-[200px]">
        {messages.length === 0 && (
          <p className="text-gray-400 text-center mt-12">
            Ask a question like "Do you have O+ available?"
          </p>
        )}

        {messages.map((m, i) => (
          <div
            key={i}
            className={`mb-3 flex ${m.role === "user" ? "justify-end" : "justify-start"}`}
          >
            <div
              className={`px-4 py-2 rounded-2xl max-w-[75%] ${
                m.role === "user"
                  ? "bg-red-500 text-white"
                  : "bg-gray-100 text-gray-800"
              }`}
            >
              {m.text}
            </div>
          </div>
        ))}

        {loading && <p className="text-gray-400 text-sm">Assistant is thinking...</p>}
      </div>

      {/* Input */}
      <form onSubmit={handleSubmit} className="flex gap-2">
        <input
          type="text"
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder="Type your question..."
          className="flex-1 border border-gray-200 rounded-lg px-4 py-2 focus:outline-none focus:ring-2 focus:ring-red-400"
        />
        <button
          type="submit"
          disabled={loading || !question.trim()}
          className="px-5 py-2 rounded-lg bg-red-500 text-white font-medium hover:bg-red-600 disabled:opacity-50"
        >
          Ask
        </button>
      </form>
    </Layout>
  );
};

export default BloodAssistant;
