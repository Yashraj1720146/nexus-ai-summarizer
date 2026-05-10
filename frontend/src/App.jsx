import { useState, useEffect, useRef } from 'react';
import ReactMarkdown from 'react-markdown';
import { Toaster, toast } from 'react-hot-toast';
import { motion, AnimatePresence } from 'framer-motion'; // NEW: UI Micro-Interactions
import { Network } from 'vis-network'; // NEW: Interactive Knowledge Graph
import { 
  Moon, Sun, Download, FileText, UploadCloud, 
  Settings2, Clock, TrendingDown, MessageSquare, 
  History, Send, Trash2, Volume2, StopCircle, Share2
} from 'lucide-react';

function App() {
  // Core State
  const [inputText, setInputText] = useState('');
  const [files, setFiles] = useState([]); // UPGRADE: Changed from 'file' to 'files' array
  const [loading, setLoading] = useState(false);
  
  // Results State
  const [summary, setSummary] = useState('');
  const [keywords, setKeywords] = useState([]);
  const [analytics, setAnalytics] = useState(null);
  const [extractedText, setExtractedText] = useState(''); 
  
  // Parameters State
  const [length, setLength] = useState('Medium');
  const [language, setLanguage] = useState('English');
  const [tone, setTone] = useState('Neutral');
  const [audience, setAudience] = useState('General');
  const [darkMode, setDarkMode] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false); // NEW: Podcast Mode State

  // Chat & History State
  const [chatHistory, setChatHistory] = useState([]);
  const [chatQuestion, setChatQuestion] = useState('');
  const [chatLoading, setChatLoading] = useState(false);
  const [savedHistory, setSavedHistory] = useState([]);
  
  // Engine Refs
  const chatEndRef = useRef(null);
  const visJsRef = useRef(null); // NEW: Graph Container Ref
  const synth = window.speechSynthesis; // NEW: Browser Audio Engine

  // Load history & theme on startup
  useEffect(() => {
    const localHistory = JSON.parse(localStorage.getItem('nexus_history')) || [];
    setSavedHistory(localHistory);
    if (chatEndRef.current) chatEndRef.current.scrollIntoView({ behavior: 'smooth' });
  }, [chatHistory]);

  useEffect(() => {
    if (darkMode) document.documentElement.classList.add('dark');
    else document.documentElement.classList.remove('dark');
  }, [darkMode]);

  // NEW ENGINE: Interactive Knowledge Graph Builder
  const initGraph = (graphData) => {
    if (!visJsRef.current || !graphData || graphData.length === 0) return;
    const nodes = [];
    const edges = [];
    const seenNodes = new Set();

    graphData.forEach(rel => {
      if (!seenNodes.has(rel.source)) {
        nodes.push({ id: rel.source, label: rel.source, color: '#6366f1', font: { color: 'white' } });
        seenNodes.add(rel.source);
      }
      if (!seenNodes.has(rel.target)) {
        nodes.push({ id: rel.target, label: rel.target, color: '#06b6d4', font: { color: 'white' } });
        seenNodes.add(rel.target);
      }
      edges.push({ from: rel.source, to: rel.target, label: rel.relation, arrows: 'to', color: '#94a3b8' });
    });

    const data = { nodes, edges };
    const options = {
      physics: { enabled: true, barnesHut: { gravitationalConstant: -2000 } },
      nodes: { shape: 'dot', size: 15 },
      edges: { font: { size: 10, align: 'middle' }, smooth: { type: 'dynamic' } }
    };
    new Network(visJsRef.current, data, options);
  };

  // UPGRADED: Real-Time Token Streaming + Multi-Doc Handling
  const processStreamingRequest = async (type) => {
    if (type === 'text' && !inputText.trim()) return toast.error("Please enter text.");
    if (type === 'pdf' && files.length === 0) return toast.error("Please upload at least one PDF.");

    setLoading(true);
    setSummary(''); setKeywords([]); setAnalytics(null); setExtractedText(''); setChatHistory([]);
    toast.loading("Establishing neural link...", { id: 'main-toast' });

    try {
      const formData = new FormData();
      formData.append('length', length);
      formData.append('language', language);
      formData.append('tone', tone);
      formData.append('audience', audience);
      
      if (type === 'text') formData.append('text', inputText);
      // Append MULTIPLE files for the Researcher Engine
      if (type === 'pdf') files.forEach(f => formData.append('files', f)); 
      
      // We will create this new streaming endpoint in the backend next
      const response = await fetch('https://nexus-backend-api-fhak.onrender.com/summarize/stream', {
        method: 'POST',
        body: formData,
      });
      
      if (!response.ok) throw new Error("Server rejected the stream.");
      
      toast.success("Receiving data stream...", { id: 'main-toast' });

      // THE CHATGPT EFFECT: Read the stream chunk by chunk
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let finalSummaryBuilder = ""; // Keep track to save to history at the end

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        
        buffer += decoder.decode(value, { stream: true });
        const parts = buffer.split('\n\n');
        buffer = parts.pop(); 

        for (const part of parts) {
          if (part.startsWith('STRUCTURE:')) {
            // 1. Receive Graph Data and Keywords first
            const data = JSON.parse(part.replace('STRUCTURE:', ''));
            setKeywords(data.keywords || []);
            setExtractedText(data.extracted_text || inputText || "PDF Content Linked.");
            setTimeout(() => initGraph(data.graph || []), 300); // Draw graph
          } else if (part.startsWith('CHUNK:')) {
            // 2. Stream the text live to the screen
            const chunk = part.replace('CHUNK:', '');
            finalSummaryBuilder += chunk;
            setSummary((prev) => prev + chunk);
          } else if (part.startsWith('STATS:')) {
            // 3. Receive Analytics at the very end
            const data = JSON.parse(part.replace('STATS:', ''));
            setAnalytics(data);
            
            // Save to Local Storage History once complete
            const newRecord = {
              id: Date.now(),
              date: new Date().toLocaleDateString(),
              title: finalSummaryBuilder.substring(0, 40) + "...",
              summary: finalSummaryBuilder,
              keywords: keywords,
              analytics: data,
              extractedText: extractedText
            };
            const updatedHistory = [newRecord, ...savedHistory].slice(0, 15);
            setSavedHistory(updatedHistory);
            localStorage.setItem('nexus_history', JSON.stringify(updatedHistory));
          }
        }
      }
      toast.success("Synthesis Complete!", { id: 'main-toast' });
    } catch (err) {
      toast.error("Stream connection failed.", { id: 'main-toast' });
    }
    setLoading(false);
  };

  // Handle Chat Feature (Unchanged logic, just styled)
  const handleChatSubmit = async (e) => {
    e.preventDefault();
    if (!chatQuestion.trim()) return;

    const userMsg = { role: 'user', text: chatQuestion };
    setChatHistory((prev) => [...prev, userMsg]);
    setChatQuestion('');
    setChatLoading(true);

    try {
      const formData = new FormData();
      formData.append('document_text', extractedText || summary);
      formData.append('question', userMsg.text);

      const response = await fetch('https://nexus-backend-api-fhak.onrender.com/chat', { method: 'POST', body: formData });
      const data = await response.json();
      
      if (response.ok) setChatHistory((prev) => [...prev, { role: 'ai', text: data.answer }]);
      else toast.error("Failed to get answer.");
    } catch (err) {
      toast.error("Chat server error.");
    }
    setChatLoading(false);
  };

  // NEW ENGINE: Podcast / Voice Mode
  const toggleSpeech = () => {
    if (isSpeaking) {
      synth.cancel();
      return setIsSpeaking(false);
    }
    // Clean markdown tags for the voice reader
    const cleanText = summary.replace(/[#*`_]/g, '');
    const utterance = new SpeechSynthesisUtterance(cleanText);
    utterance.onend = () => setIsSpeaking(false);
    setIsSpeaking(true);
    synth.speak(utterance);
  };

  const loadHistoryItem = (item) => {
    setSummary(item.summary);
    setKeywords(item.keywords || []);
    setAnalytics(item.analytics || null);
    setExtractedText(item.extractedText || "");
    setChatHistory([]);
    toast.success("Loaded from history");
  };

  const clearHistory = () => {
    setSavedHistory([]);
    localStorage.removeItem('nexus_history');
    toast.success("History cleared");
  };

  const downloadSummary = () => {
    const fileBlob = new Blob([summary], {type: 'text/plain'});
    const element = document.createElement("a");
    element.href = URL.createObjectURL(fileBlob);
    element.download = "Nexus_Summary.txt";
    document.body.appendChild(element); 
    element.click();
    toast.success("Downloaded!");
  };

  return (
    <div className="min-h-screen flex bg-gray-50 dark:bg-slate-900 text-slate-800 dark:text-slate-200 font-sans transition-colors duration-300">
      <Toaster position="top-right" />
      
      {/* Sidebar: History */}
      <div className="hidden lg:flex flex-col w-72 bg-white dark:bg-slate-800 border-r border-gray-200 dark:border-slate-700 shadow-sm z-10">
        <div className="p-6 flex items-center justify-between border-b dark:border-slate-700">
          <h2 className="text-lg font-bold flex items-center gap-2"><History size={20} className="text-indigo-500"/> History</h2>
          {savedHistory.length > 0 && (
            <button onClick={clearHistory} className="text-red-400 hover:text-red-600 transition" title="Clear History"><Trash2 size={18}/></button>
          )}
        </div>
        <div className="flex-1 overflow-y-auto p-4 space-y-3 custom-scrollbar">
          {savedHistory.length === 0 ? (
            <p className="text-sm text-gray-400 text-center mt-10">No recent summaries.</p>
          ) : (
            savedHistory.map((item) => (
              <motion.div 
                initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }}
                key={item.id} onClick={() => loadHistoryItem(item)}
                className="p-3 bg-gray-50 dark:bg-slate-700/50 hover:bg-indigo-50 dark:hover:bg-slate-700 rounded-lg cursor-pointer border border-transparent hover:border-indigo-200 dark:hover:border-slate-600 transition group"
              >
                <div className="text-xs text-indigo-500 font-semibold mb-1">{item.date}</div>
                <div className="text-sm font-medium line-clamp-2">{item.title}</div>
              </motion.div>
            ))
          )}
        </div>
      </div>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col h-screen overflow-y-auto custom-scrollbar">
        
        {/* Top Navbar */}
        <header className="px-8 py-6 flex justify-between items-center max-w-7xl mx-auto w-full">
          <div>
            <h1 className="text-3xl font-extrabold tracking-tight bg-clip-text text-transparent bg-gradient-to-r from-indigo-600 to-cyan-500 dark:from-indigo-400 dark:to-cyan-400">
              Nexus Summarizer
            </h1>
            <p className="text-sm text-slate-500 dark:text-slate-400 font-medium mt-1">Enterprise Document Intelligence</p>
          </div>
          <button onClick={() => setDarkMode(!darkMode)} className="p-2.5 rounded-full bg-white dark:bg-slate-800 shadow border border-gray-200 dark:border-slate-700 hover:scale-105 transition">
            {darkMode ? <Sun size={20} className="text-amber-400" /> : <Moon size={20} className="text-slate-600" />}
          </button>
        </header>

        <main className="px-8 pb-12 max-w-7xl mx-auto w-full flex-1 grid grid-cols-1 xl:grid-cols-12 gap-8">
          
          {/* LEFT COLUMN: Inputs & Config */}
          <div className="xl:col-span-5 space-y-6">
            
            {/* Advanced Settings */}
            <div className="bg-white dark:bg-slate-800 p-6 rounded-2xl shadow-sm border border-gray-100 dark:border-slate-700">
              <h3 className="flex items-center gap-2 font-bold text-lg mb-5 pb-3 border-b dark:border-slate-700">
                <Settings2 size={18} className="text-indigo-500"/> Analysis Parameters
              </h3>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-500 uppercase mb-1">Length</label>
                  <select value={length} onChange={(e) => setLength(e.target.value)} className="w-full text-sm p-2.5 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg focus:ring-2 focus:ring-indigo-500 outline-none">
                    <option>Short (Bullet points)</option><option>Medium (Standard)</option><option>Long (Detailed)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-500 uppercase mb-1">Language</label>
                  <select value={language} onChange={(e) => setLanguage(e.target.value)} className="w-full text-sm p-2.5 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg focus:ring-2 focus:ring-indigo-500 outline-none">
                    <option>English</option><option>Spanish</option><option>French</option><option>German</option><option>Hindi</option><option>Marathi</option><option>Mandarin</option><option>Japanese</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-500 uppercase mb-1">Tone</label>
                  <select value={tone} onChange={(e) => setTone(e.target.value)} className="w-full text-sm p-2.5 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg focus:ring-2 focus:ring-indigo-500 outline-none">
                    <option>Neutral / Academic</option><option>Professional / Corporate</option><option>Casual / Conversational</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-500 uppercase mb-1">Audience</label>
                  <select value={audience} onChange={(e) => setAudience(e.target.value)} className="w-full text-sm p-2.5 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg focus:ring-2 focus:ring-indigo-500 outline-none">
                    <option>General Public</option><option>Expert / Domain Specific</option><option>Explain like I'm 5</option>
                  </select>
                </div>
              </div>
            </div>

            {/* Input Data */}
            <div className="bg-white dark:bg-slate-800 p-6 rounded-2xl shadow-sm border border-gray-100 dark:border-slate-700 space-y-6">
              <div>
                <label className="flex items-center gap-2 font-bold mb-3"><FileText size={18} className="text-cyan-500"/> Raw Text Input</label>
                <textarea
                  className="w-full text-sm p-3 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl focus:ring-2 focus:ring-cyan-500 outline-none"
                  rows="4" placeholder="Paste your article here..."
                  value={inputText} onChange={(e) => setInputText(e.target.value)}
                />
                <button onClick={() => processStreamingRequest('text')} disabled={loading} className="mt-3 w-full bg-slate-800 hover:bg-slate-900 dark:bg-slate-700 dark:hover:bg-slate-600 text-white font-medium py-2.5 rounded-xl transition">
                  {loading && !files.length ? 'Streaming...' : 'Summarize Text'}
                </button>
              </div>

              <div className="relative flex items-center py-2">
                <div className="flex-grow border-t dark:border-slate-700"></div>
                <span className="mx-4 text-xs font-bold text-slate-400 uppercase">Or</span>
                <div className="flex-grow border-t dark:border-slate-700"></div>
              </div>

              <div>
                <label className="flex items-center gap-2 font-bold mb-3"><UploadCloud size={18} className="text-indigo-500"/> PDF Synthesis</label>
                <input
                  type="file" multiple accept="application/pdf" onChange={(e) => setFiles(Array.from(e.target.files))}
                  className="w-full text-sm file:mr-4 file:py-2.5 file:px-4 file:rounded-lg file:border-0 file:font-semibold file:bg-indigo-50 file:text-indigo-700 hover:file:bg-indigo-100 dark:file:bg-indigo-900/30 dark:file:text-indigo-400 border border-slate-200 dark:border-slate-700 rounded-xl p-2 bg-slate-50 dark:bg-slate-900"
                />
                <p className="text-xs text-slate-500 mt-2">{files.length} document(s) selected.</p>
                <button onClick={() => processStreamingRequest('pdf')} disabled={loading} className="mt-3 w-full bg-indigo-600 hover:bg-indigo-700 text-white font-medium py-2.5 rounded-xl transition shadow-md shadow-indigo-200 dark:shadow-none">
                  {loading && files.length > 0 ? 'Analyzing Documents...' : 'Analyze PDF(s)'}
                </button>
              </div>
            </div>
          </div>

          {/* RIGHT COLUMN: Results & Chat */}
          <div className="xl:col-span-7 flex flex-col gap-6">
            
            <AnimatePresence>
              {/* Analytics Dashboard (Animated) */}
              {analytics && (
                <motion.div initial={{ opacity: 0, y: -20 }} animate={{ opacity: 1, y: 0 }} className="grid grid-cols-2 gap-4">
                  <div className="bg-white dark:bg-slate-800 p-4 rounded-2xl border border-emerald-100 dark:border-emerald-900/30 shadow-sm flex items-center gap-4">
                    <div className="p-3 bg-emerald-100 dark:bg-emerald-900/40 text-emerald-600 dark:text-emerald-400 rounded-xl"><TrendingDown size={24} /></div>
                    <div>
                      <p className="text-xs font-bold text-slate-400 uppercase tracking-wider">Word Reduction</p>
                      <p className="text-xl font-extrabold text-slate-700 dark:text-slate-200">
                        {analytics.summary_words} <span className="text-sm font-medium text-slate-400">/ {analytics.original_words}</span>
                      </p>
                    </div>
                  </div>
                  <div className="bg-white dark:bg-slate-800 p-4 rounded-2xl border border-amber-100 dark:border-amber-900/30 shadow-sm flex items-center gap-4">
                    <div className="p-3 bg-amber-100 dark:bg-amber-900/40 text-amber-600 dark:text-amber-400 rounded-xl"><Clock size={24} /></div>
                    <div>
                      <p className="text-xs font-bold text-slate-400 uppercase tracking-wider">Time Saved</p>
                      <p className="text-xl font-extrabold text-slate-700 dark:text-slate-200">~{analytics.time_saved_mins} mins</p>
                    </div>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            {/* Summary Output Area */}
            <div className="bg-white dark:bg-slate-800 p-6 rounded-2xl shadow-sm border border-gray-100 dark:border-slate-700 flex-1 min-h-[400px] flex flex-col relative">
              <div className="flex justify-between items-center mb-6 pb-4 border-b dark:border-slate-700">
                <h2 className="text-xl font-bold flex items-center gap-2">Analysis Results</h2>
                
                {summary && (
                  <div className="flex gap-3">
                    {/* NEW: Podcast Voice Button */}
                    <button onClick={toggleSpeech} className={`flex items-center gap-2 text-sm font-semibold px-3 py-1.5 rounded-lg transition ${isSpeaking ? 'bg-red-100 text-red-600 dark:bg-red-900/30 dark:text-red-400 animate-pulse' : 'bg-slate-100 text-slate-700 dark:bg-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-600'}`}>
                      {isSpeaking ? <StopCircle size={16}/> : <Volume2 size={16}/>} Listen
                    </button>
                    <button onClick={downloadSummary} className="flex items-center gap-2 text-sm font-semibold bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-600 px-3 py-1.5 rounded-lg transition">
                      <Download size={16} /> Export
                    </button>
                  </div>
                )}
              </div>

              {summary ? (
                <div className="flex-1 flex flex-col">
                  {/* Markdown Summary Content */}
                  <div className="prose dark:prose-invert max-w-none text-[15px] leading-relaxed mb-8 flex-1">
                    <ReactMarkdown>{summary}</ReactMarkdown>
                    {loading && <span className="inline-block w-2 h-4 ml-1 bg-indigo-500 animate-pulse"></span>}
                  </div>
                  
                  {/* Keyword Badges */}
                  {keywords.length > 0 && (
                    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="pt-4 border-t dark:border-slate-700 mt-auto">
                      <p className="text-xs font-bold uppercase text-slate-400 mb-3 tracking-wider">Extracted Entities</p>
                      <div className="flex flex-wrap gap-2">
                        {keywords.map((kw, i) => (
                          <span key={i} className="px-3 py-1 bg-cyan-50 dark:bg-cyan-900/20 text-cyan-700 dark:text-cyan-400 text-sm font-medium rounded-full border border-cyan-200 dark:border-cyan-800/50">
                            {kw}
                          </span>
                        ))}
                      </div>
                    </motion.div>
                  )}
                </div>
              ) : (
                <div className="flex-1 flex flex-col items-center justify-center text-slate-400 dark:text-slate-500 opacity-60">
                  <div className="p-6 bg-slate-50 dark:bg-slate-900 rounded-full mb-4">
                    <MessageSquare size={48} className="text-slate-300 dark:text-slate-600" />
                  </div>
                  <p className="font-medium">Run an analysis to see the magic happen.</p>
                </div>
              )}
            </div>

            {/* NEW ENGINE: 3D Knowledge Graph */}
            <AnimatePresence>
              {summary && (
                <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} className="bg-white dark:bg-slate-800 p-6 rounded-2xl shadow-sm border border-gray-100 dark:border-slate-700 h-[350px] flex flex-col">
                   <h3 className="text-lg font-bold mb-4 flex items-center gap-2"><Share2 size={18} className="text-indigo-500"/> Concept Map</h3>
                   <div ref={visJsRef} className="flex-1 w-full bg-slate-50 dark:bg-slate-900/50 rounded-xl border border-slate-100 dark:border-slate-700" />
                </motion.div>
              )}
            </AnimatePresence>

            {/* AI Document Chat Feature */}
            {summary && (
              <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} className="bg-white dark:bg-slate-800 rounded-2xl shadow-sm border border-indigo-100 dark:border-indigo-900/50 overflow-hidden flex flex-col h-[350px]">
                <div className="bg-indigo-50 dark:bg-indigo-900/20 px-4 py-3 border-b border-indigo-100 dark:border-indigo-900/50 flex justify-between items-center">
                  <h3 className="font-bold text-indigo-800 dark:text-indigo-400 flex items-center gap-2">
                    <MessageSquare size={18} /> Chat with Document
                  </h3>
                  <span className="text-xs bg-indigo-200 dark:bg-indigo-800 text-indigo-700 dark:text-indigo-300 px-2 py-0.5 rounded-full font-bold uppercase">Beta</span>
                </div>
                
                <div className="flex-1 overflow-y-auto p-4 space-y-4 custom-scrollbar bg-slate-50/50 dark:bg-slate-900/30">
                  {chatHistory.length === 0 && (
                     <div className="text-center text-sm text-slate-500 dark:text-slate-400 mt-10">Ask me anything about the document above!</div>
                  )}
                  {chatHistory.map((msg, idx) => (
                    <div key={idx} className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                      <div className={`max-w-[80%] p-3 rounded-2xl text-sm ${msg.role === 'user' ? 'bg-indigo-600 text-white rounded-br-none' : 'bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 rounded-bl-none'}`}>
                        {msg.text}
                      </div>
                    </div>
                  ))}
                  {chatLoading && (
                    <div className="flex justify-start">
                      <div className="bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 p-3 rounded-2xl rounded-bl-none flex gap-1">
                        <span className="w-2 h-2 bg-indigo-400 rounded-full animate-bounce"></span>
                        <span className="w-2 h-2 bg-indigo-400 rounded-full animate-bounce delay-75"></span>
                        <span className="w-2 h-2 bg-indigo-400 rounded-full animate-bounce delay-150"></span>
                      </div>
                    </div>
                  )}
                  <div ref={chatEndRef} />
                </div>

                <form onSubmit={handleChatSubmit} className="p-3 border-t dark:border-slate-700 bg-white dark:bg-slate-800 flex gap-2">
                  <input
                    type="text"
                    value={chatQuestion}
                    onChange={(e) => setChatQuestion(e.target.value)}
                    placeholder="E.g., What is the main conclusion?"
                    className="flex-1 bg-slate-100 dark:bg-slate-900 border-none rounded-xl px-4 py-2 text-sm focus:ring-2 focus:ring-indigo-500 outline-none"
                  />
                  <button type="submit" disabled={chatLoading} className="p-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl transition">
                    <Send size={18} />
                  </button>
                </form>
              </motion.div>
            )}
            
          </div>
        </main>
      </div>
    </div>
  );
}

export default App;
