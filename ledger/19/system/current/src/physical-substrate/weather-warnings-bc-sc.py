import requests

CIDADE = "Balneário Camboriú - SC"
CODIGO_IBGE = "4202008"
URL_INMET = "https://apiprevmet3.inmet.gov.br/avisos/ativos"

CORES_SEVERIDADE = {
    "perigo potencial": "Amarelo",
    "perigo": "Laranja",
    "grande perigo": "Vermelho",
}


def obter_cor_severidade(severidade):
    if not severidade:
        return None
    return CORES_SEVERIDADE.get(str(severidade).strip().lower())


def verificar_alertas_bc():
    headers = {
        "User-Agent": "Mozilla/5.0 (compatible; MonitoramentoMeteorologicoBC/1.0)"
    }

    try:
        response = requests.get(URL_INMET, headers=headers, timeout=15)
        response.raise_for_status()
        dados = response.json()

        alertas_encontrados = []

        # O JSON costuma agrupar os avisos por categorias (ex: "hoje", "futuro")
        for categoria, lista_alertas in dados.items():
            if not isinstance(lista_alertas, list):
                continue

            for alerta in lista_alertas:
                municipios = str(alerta.get("municipios", ""))
                geocodes = str(alerta.get("geocodes", ""))

                # Verifica pelo código IBGE ou pelo nome da cidade
                if (
                    CODIGO_IBGE in municipios
                    or CODIGO_IBGE in geocodes
                    or "Balneário Camboriú" in municipios
                ):
                    severidade = alerta.get("severidade", "Não informada")
                    cor = obter_cor_severidade(severidade)

                    alertas_encontrados.append({
                        "periodo": categoria,
                        "evento": alerta.get("descricao", "Não informado"),
                        "severidade": severidade,
                        "cor": cor,
                        "inicio": alerta.get("data_inicio", "Não informado"),
                        "fim": alerta.get("data_fim", "Não informado"),
                        "riscos": alerta.get("riscos", []),
                        "instrucoes": alerta.get("instrucoes", []),
                    })

        return alertas_encontrados

    except requests.exceptions.RequestException as e:
        print(f"Erro de conexão ao consultar o INMET: {e}")
        return None
    except ValueError:
        print("Erro: A resposta do INMET não retornou um JSON válido.")
        return None


if __name__ == "__main__":
    print(f"Consultando alertas do INMET para {CIDADE} (IBGE: {CODIGO_IBGE})...\n")
    alertas = verificar_alertas_bc()

    if alertas is None:
        print("Não foi possível concluir a verificação.")
    elif alertas:
        print(f"⚠️ {len(alertas)} alerta(s) ativo(s) para {CIDADE}:\n")
        for i, a in enumerate(alertas, start=1):
            severidade_texto = (
                f"{a['severidade']} ({a['cor']})" if a["cor"] else a["severidade"]
            )

            print(f"--- Alerta {i} ({a['periodo']}) ---")
            print(f"Severidade : {severidade_texto}")
            print(f"Evento     : {a['evento']}")
            print(f"Início     : {a['inicio']}")
            print(f"Fim        : {a['fim']}")

            if a["riscos"]:
                print(f"Riscos     : {a['riscos']}")
            if a["instrucoes"]:
                print(f"Instruções : {a['instrucoes']}")
            print()
    else:
        print(f"✅ Nenhum alerta meteorológico ativo do INMET para {CIDADE} no momento.")