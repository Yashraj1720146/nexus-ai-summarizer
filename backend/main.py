from fastapi import FastAPI, UploadFile, File, Form, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
from PyPDF2 import PdfReader
import google.generativeai as genai
import io
import json
from typing import List, Optional

app = FastAPI(title="Nexus Summarizer API")

# allow requests from our local React dev server so browsers don't block us
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"], 
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# plug in the API key here
genai.configure(api_key="GEMINI_API_KEY")
model = genai.GenerativeModel('gemini-2.5-flash')

# --- UTILITY FUNCTIONS ---

def get_word_count(text: str) -> int:
    # quick utility to count words for our analytics dashboard
    if not text:
        return 0
    return len(text.split())

def extract_pdf_text(files: List[UploadFile]) -> str:
    # Upgraded to handle MULTIPLE pdfs at once
    combined_text = ""
    for file in files:
        if file.filename: # check if it's a valid file
            try:
                reader = PdfReader(io.BytesIO(file.file.read()))
                for page in reader.pages:
                    page_text = page.extract_text()
                    if page_text:
                        combined_text += page_text + "\n"
            except Exception as e:
                print(f"Error reading PDF {file.filename}: {e}")
    return combined_text


# --- ENDPOINTS ---

@app.post("/summarize/stream")
async def summarize_stream(
    text: Optional[str] = Form(""),
    files: Optional[List[UploadFile]] = File(None),
    length: str = Form("Medium"),
    language: str = Form("English"),
    tone: str = Form("Neutral"),
    audience: str = Form("General")
):
    """
    NEW GOD-TIER ENDPOINT:
    Handles Text + Multi-PDFs, generates Knowledge Graph data, and streams the summary live.
    """
    
    # 1. Compile all incoming data (Text + PDFs)
    content = text or ""
    if files:
        content += "\n" + extract_pdf_text(files)
        
    if not content.strip():
        raise HTTPException(status_code=400, detail="Hey, you forgot to send the text or PDF!")

    # 2. The Streaming Generator
    async def generate_stream():
        try:
            # PHASE 1: Fetch the Graph Data and Keywords strictly as JSON
            structure_prompt = f"""
            Analyze the following text. Return ONLY a valid JSON object.
            {{
                "keywords": ["keyword1", "keyword2", "keyword3", "keyword4", "keyword5"],
                "graph": [
                    {{"source": "Concept A", "target": "Concept B", "relation": "how they connect"}}
                ]
            }}
            Generate a maximum of 8 key relationships for the graph.
            Text: {content[:8000]} # Limiting context slightly for faster structure generation
            """
            
            # Force JSON output so the React frontend vis-network doesn't crash
            struct_response = model.generate_content(structure_prompt, generation_config={"response_mime_type": "application/json"})
            yield f"STRUCTURE:{struct_response.text}\n\n"

            # PHASE 2: Stream the Summary Content live
            summary_prompt = f"""
            Analyze the following text and generate a high-quality summary.
            
            Settings:
            - Length: {length}
            - Language: {language}
            - Tone: {tone}
            - Target Audience: {audience}
            
            Format nicely in Markdown. Do not wrap it in JSON.
            
            Source Text:
            {content}
            """
            
            stream_response = model.generate_content(summary_prompt, stream=True)
            full_summary = ""
            
            # Yield chunks of text as soon as Gemini creates them
            for chunk in stream_response:
                if chunk.text:
                    full_summary += chunk.text
                    yield f"CHUNK:{chunk.text}\n\n"

            # PHASE 3: Calculate Analytics (Using your exact existing logic)
            original_words = get_word_count(content)
            summary_words = get_word_count(full_summary)
            words_saved = max(0, original_words - summary_words)
            time_saved_mins = max(1, round(words_saved / 238)) 
            
            stats = {
                "original_words": original_words,
                "summary_words": summary_words,
                "time_saved_mins": time_saved_mins,
                "extracted_text": content # Sending this back for the Chat context
            }
            yield f"STATS:{json.dumps(stats)}\n\n"

        except Exception as e:
            print(f"Streaming Error: {e}")
            yield f"CHUNK:\n\n**System Error:** {str(e)}\n\n"

    # Return the Server-Sent Events stream
    return StreamingResponse(generate_stream(), media_type="text/event-stream")


@app.post("/chat")
async def chat_with_document(
    document_text: str = Form(...),
    question: str = Form(...)
):
    """
    Kept your exact Chat Endpoint logic!
    """
    if not document_text.strip() or not question.strip():
        raise HTTPException(status_code=400, detail="Missing document text or question.")
        
    try:
        prompt = f"""
        You are a helpful AI assistant. Answer the user's question based strictly on the provided document.
        If the answer is not in the document, say "I cannot find the answer to this in the uploaded document."
        
        Document:
        {document_text[:15000]} # Soft limit to prevent massive payload crashes
        
        Question: {question}
        """
        
        response = model.generate_content(prompt)
        return {"answer": response.text}
        
    except Exception as e:
        print(f"Chat error: {e}")
        raise HTTPException(status_code=500, detail="Failed to generate an answer.")