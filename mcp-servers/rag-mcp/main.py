import os
import uuid
import chromadb
from mcp.server.fastmcp import FastMCP

mcp = FastMCP("rag-mcp")

KB_DIR = os.path.join(os.getcwd(), "knowledge_base", "chroma_db")
os.makedirs(KB_DIR, exist_ok=True)

# chromadb will automatically use all-MiniLM-L6-v2 to compute embeddings
client = chromadb.PersistentClient(path=KB_DIR)
collection = client.get_or_create_collection(name="exploits")

@mcp.tool()
def ingest_exploit_doc(file_path: str, cve_id: str = None) -> str:
    """
    Lee un archivo local (.md, .txt, .json) y lo añade a la base de conocimiento vectorial de exploits.
    """
    if not os.path.exists(file_path):
        return f"Error: No se encontró el archivo {file_path}"
        
    try:
        with open(file_path, 'r', encoding='utf-8', errors='ignore') as f:
            content = f.read()
            
        doc_id = str(uuid.uuid4())
        meta = {"source": file_path}
        if cve_id:
            meta["cve_id"] = cve_id
            
        # Chunking: for simplicity, we ingest the whole document. 
        # In production, large files should be chunked.
        collection.add(
            documents=[content],
            metadatas=[meta],
            ids=[doc_id]
        )
        return f"Documento {file_path} ingestado correctamente en la colección 'exploits' (ID: {doc_id})."
    except Exception as e:
        return f"Error ingestando documento: {str(e)}"

@mcp.tool()
def ingest_exploit_text(content: str, metadata: dict = None) -> str:
    """
    Ingesta texto crudo directamente a la base vectorial. 
    metadata: Diccionario opcional con propiedades (ej: {"cve_id": "CVE-2023-111"}).
    """
    try:
        doc_id = str(uuid.uuid4())
        meta = {}
        if metadata:
            # ChromaDB requires metadata values to be string, int, float, or bool
            meta = {k: str(v) for k, v in metadata.items()}
            
        # ChromaDB cannot accept empty dict for metadatas, add a default key if empty
        if not meta:
            meta = {"type": "text"}
            
        collection.add(
            documents=[content],
            metadatas=[meta],
            ids=[doc_id]
        )
        return f"Texto ingestado correctamente (ID: {doc_id})."
    except Exception as e:
        return f"Error ingestando texto: {str(e)}"

@mcp.tool()
def search_exploit_rag(query: str, cve_id: str = None, n_results: int = 3) -> str:
    """
    Busca exploits y vulnerabilidades en la base de conocimientos RAG.
    Devuelve los fragmentos más relevantes para anclar el ataque a hechos documentados.
    """
    try:
        where_clause = {"cve_id": cve_id} if cve_id else None
        
        results = collection.query(
            query_texts=[query],
            n_results=n_results,
            where=where_clause
        )
        
        if not results['documents'] or not results['documents'][0]:
            return "No se encontraron exploits relevantes para esa consulta en la base de conocimiento local."
            
        docs = results['documents'][0]
        metas = results['metadatas'][0]
        
        response = "RESULTADOS RAG (CONOCIMIENTO VECTORIAL):\n\n"
        for i, (doc, meta) in enumerate(zip(docs, metas)):
            response += f"--- Resultado {i+1} (Metadata: {meta}) ---\n{doc}\n\n"
            
        return response
    except Exception as e:
        return f"Error en búsqueda RAG: {str(e)}"

if __name__ == "__main__":
    mcp.run()
