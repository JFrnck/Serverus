from mcp.server.fastmcp import FastMCP
import docker
from kubernetes import client, config
import json

# Initialize the MCP server
mcp = FastMCP("infra-mcp")

@mcp.tool()
def execute_in_sandbox(command: str, image: str = "kalilinux/kali-rolling") -> str:
    """
    Executes a bash command in an ephemeral Docker container.
    This acts as a secure sandbox, capturing stdout and stderr.
    """
    try:
        client_docker = docker.from_env()
        # Run the container, auto-removing it when done
        output = client_docker.containers.run(
            image,
            command=["bash", "-c", command],
            remove=True,
            stderr=True,
            stdout=True
        )
        return output.decode('utf-8', errors='replace')
    except docker.errors.ContainerError as e:
        return f"Sandbox ContainerError: {e.stderr.decode('utf-8', errors='replace')}"
    except docker.errors.ImageNotFound:
        return f"Sandbox Error: Image {image} not found. Ensure it is pulled."
    except Exception as e:
        return f"Sandbox Unexpected Error: {str(e)}"

@mcp.tool()
def deploy_k8s_job(task_config: str) -> str:
    """
    Deploys a Kubernetes Job based on the provided task_config JSON.
    Example config: {"name": "nmap-scan", "image": "kalilinux/kali-rolling", "command": ["nmap", "-sV", "target"]}
    """
    try:
        # Load local kube config (works with Docker Desktop k8s node)
        config.load_kube_config()
        batch_v1 = client.BatchV1Api()
        
        parsed_config = json.loads(task_config)
        name = parsed_config.get("name", "security-job")
        image = parsed_config.get("image", "kalilinux/kali-rolling")
        cmd = parsed_config.get("command", ["echo", "No command specified"])
        
        # Define the job
        job = client.V1Job(
            api_version="batch/v1",
            kind="Job",
            metadata=client.V1ObjectMeta(name=name),
            spec=client.V1JobSpec(
                template=client.V1PodTemplateSpec(
                    spec=client.V1PodSpec(
                        containers=[
                            client.V1Container(
                                name=name,
                                image=image,
                                command=cmd
                            )
                        ],
                        restart_policy="Never"
                    )
                )
            )
        )
        
        # Create the job in the default namespace
        api_response = batch_v1.create_namespaced_job(
            body=job,
            namespace="default"
        )
        return f"Job created. Status: '{str(api_response.status)}'"
    except Exception as e:
        return f"Error deploying k8s job: {str(e)}"

@mcp.tool()
def clone_namespace(source: str, target: str) -> str:
    """
    Clones a Kubernetes namespace (Shadow Environments).
    (Placeholder implementation for Phase 1 architectural setup)
    """
    return f"Namespace {source} theoretically cloned to {target} (Implementation pending full resource traversal)"

@mcp.tool()
def run_cspm_scan(directory_path: str) -> str:
    """
    Ejecuta un escaneo CSPM de Infraestructura (Checkov) sobre un directorio.
    Analiza Dockerfiles, Kubernetes manifests, y devuelve solo los fallos estructurados.
    """
    import subprocess
    try:
        # Ejecutar checkov usando uv run u omitiendo si checkov está en el path local del venv
        result = subprocess.run(
            ["checkov", "-d", directory_path, "-o", "json"],
            capture_output=True,
            text=True
        )
        
        if not result.stdout:
            return f"No se pudo ejecutar Checkov o la salida está vacía. stderr: {result.stderr}"
            
        try:
            data = json.loads(result.stdout)
            
            if isinstance(data, dict):
                data = [data]
                
            failed_checks = []
            
            for report in data:
                if "results" in report and "failed_checks" in report["results"]:
                    for check in report["results"]["failed_checks"]:
                        failed_checks.append({
                            "file": check.get("file_path"),
                            "check_id": check.get("check_id"),
                            "check_name": check.get("check_name"),
                            "severity": check.get("severity", "UNKNOWN"),
                            "resource": check.get("resource")
                        })
                        
            if not failed_checks:
                return "CSPM Scan Completado. No se encontraron malas prácticas."
                
            return json.dumps({"failed_checks": failed_checks}, indent=2)
            
        except json.JSONDecodeError:
            return f"Error parseando JSON de Checkov. Salida cruda:\n{result.stdout[:500]}"
            
    except Exception as e:
        return f"Error crítico ejecutando CSPM Scan: {str(e)}"

if __name__ == "__main__":
    # Runs the server using STDIO transport by default in FastMCP
    mcp.run()
