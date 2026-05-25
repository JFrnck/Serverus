import os
import json
import re
from typing import List, Dict, Any, Tuple
import pandas as pd
import numpy as np
from mcp.server.fastmcp import FastMCP
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.decomposition import PCA
from sklearn.cluster import KMeans, DBSCAN
from sklearn.ensemble import IsolationForest, RandomForestClassifier

mcp = FastMCP("ml-mcp")

OUTPUT_DIR = os.path.join(os.getcwd(), "outputs")
os.makedirs(OUTPUT_DIR, exist_ok=True)

def auto_load_and_vectorize(file_path: str) -> Tuple[pd.DataFrame, pd.DataFrame]:
    """
    Hybrid loader: 
    - If .csv/.json, load as tabular DataFrame.
    - If .txt/.log, load lines, apply TF-IDF, and return vector DataFrame + original texts.
    """
    ext = os.path.splitext(file_path)[1].lower()
    
    if ext in ['.csv']:
        df = pd.read_csv(file_path)
        # Select numeric columns for ML algorithms
        numeric_df = df.select_dtypes(include=[np.number])
        if numeric_df.empty:
             raise ValueError("CSV contains no numeric columns for clustering/anomaly detection.")
        return df, numeric_df
    elif ext in ['.json']:
        df = pd.read_json(file_path)
        numeric_df = df.select_dtypes(include=[np.number])
        if numeric_df.empty:
             raise ValueError("JSON contains no numeric columns.")
        return df, numeric_df
    else:
        # Treat as raw text / log lines
        with open(file_path, 'r', encoding='utf-8', errors='replace') as f:
            lines = [line.strip() for line in f if line.strip()]
        
        if not lines:
            raise ValueError("File is empty.")
            
        vectorizer = TfidfVectorizer(max_features=5000, stop_words='english')
        X = vectorizer.fit_transform(lines)
        
        # Apply PCA if dimensionality is high (e.g., > 100)
        if X.shape[1] > 100:
            pca = PCA(n_components=min(100, X.shape[0]))
            X_reduced = pca.fit_transform(X.toarray())
        else:
            X_reduced = X.toarray()
            
        df_original = pd.DataFrame({"raw_text": lines})
        df_numeric = pd.DataFrame(X_reduced)
        
        return df_original, df_numeric

def save_report_and_summarize(filename: str, report_data: List[Dict[str, Any]], summary_text: str) -> str:
    """Saves the full report physically and returns the top 50 to the LLM."""
    full_path = os.path.join(OUTPUT_DIR, filename)
    with open(full_path, 'w', encoding='utf-8') as f:
        json.dump(report_data, f, indent=2)
        
    top_50 = report_data[:50]
    return f"{summary_text}\n\nEl reporte completo está guardado en {full_path}.\n\nAquí tienes el Top {len(top_50)} más crítico para tu análisis inmediato:\n{json.dumps(top_50, indent=2)}"


@mcp.tool()
def cluster_logs(file_path: str, method: str = "kmeans", n_clusters: int = 5) -> str:
    """
    Groups repetitive log results.
    method: 'kmeans' or 'dbscan'
    """
    try:
        df_orig, df_num = auto_load_and_vectorize(file_path)
        
        if method.lower() == "kmeans":
            model = KMeans(n_clusters=min(n_clusters, len(df_orig)), random_state=42)
            labels = model.fit_predict(df_num)
        elif method.lower() == "dbscan":
            model = DBSCAN(eps=0.5, min_samples=5)
            labels = model.fit_predict(df_num)
        else:
            return f"Error: Unknown clustering method '{method}'"
            
        df_orig['cluster'] = labels
        
        # Extract centroids / representative samples per cluster
        report = []
        unique_clusters = set(labels)
        for cluster_id in unique_clusters:
            cluster_data = df_orig[df_orig['cluster'] == cluster_id]
            sample = cluster_data.iloc[0].to_dict() # Take first as representative
            report.append({
                "cluster_id": int(cluster_id),
                "count": len(cluster_data),
                "representative_sample": sample
            })
            
        summary = f"Se procesaron {len(df_orig)} registros. Se identificaron {len(unique_clusters)} clusters (comportamientos únicos)."
        return save_report_and_summarize(f"clusters_{os.path.basename(file_path)}.json", report, summary)
        
    except Exception as e:
        return f"Error clustering logs: {str(e)}"

@mcp.tool()
def detect_anomalies(file_path: str, column_target: str = None) -> str:
    """
    Detects outliers in traffic sequences or continuous logs using Isolation Forest.
    """
    try:
        df_orig, df_num = auto_load_and_vectorize(file_path)
        
        # Contamination = 0.05 implies we expect 5% anomalies
        iso_forest = IsolationForest(contamination=0.05, random_state=42)
        preds = iso_forest.fit_predict(df_num)
        
        # Isolation forest returns -1 for anomalies, 1 for normal
        df_orig['is_anomaly'] = preds == -1
        anomalies = df_orig[df_orig['is_anomaly']]
        
        report = anomalies.drop(columns=['is_anomaly']).to_dict(orient='records')
        
        summary = f"Se procesaron {len(df_orig)} logs. Se detectaron {len(report)} anomalías."
        return save_report_and_summarize(f"anomalies_{os.path.basename(file_path)}.json", report, summary)
        
    except Exception as e:
        return f"Error detecting anomalies: {str(e)}"

@mcp.tool()
def extract_entities(file_path: str, entity_types: list = ["ip", "hash", "aws_token"]) -> str:
    """
    NLP/Regex tool to extract entities from massive files without using complex ML.
    Processes by chunks.
    """
    try:
        patterns = {
            "ip": r'\b(?:[0-9]{1,3}\.){3}[0-9]{1,3}\b',
            "hash": r'\b[a-fA-F0-9]{32,64}\b', # MD5, SHA1, SHA256
            "aws_token": r'\bAKIA[0-9A-Z]{16}\b'
        }
        
        found_entities = {t: set() for t in entity_types}
        total_lines = 0
        
        # Read file line by line to handle massive RAM dumps
        with open(file_path, 'r', encoding='utf-8', errors='ignore') as f:
            for line in f:
                total_lines += 1
                for t in entity_types:
                    if t in patterns:
                        matches = re.findall(patterns[t], line)
                        for m in matches:
                            found_entities[t].add(m)
                            
        # Flatten for report
        report = []
        total_found = 0
        for t, values in found_entities.items():
            for v in values:
                report.append({"type": t, "value": v})
                total_found += 1
                
        summary = f"Se escanearon {total_lines} líneas. Se encontraron {total_found} entidades de interés."
        return save_report_and_summarize(f"entities_{os.path.basename(file_path)}.json", report, summary)
        
    except Exception as e:
        return f"Error extracting entities: {str(e)}"

@mcp.tool()
def classify_attack(file_path: str, model_path: str = None) -> str:
    """
    Supervised classification (Random Forest).
    Placeholder implementation for future supervised learning tasks.
    """
    if not model_path or not os.path.exists(model_path):
        return "Error: classify_attack requiere un 'model_path' válido con un modelo pre-entrenado (.pkl). Actualmente no hay modelos etiquetados disponibles."
    
    return "Esqueleto funcional: Clasificación pendiente de implementación."

if __name__ == "__main__":
    mcp.run()
