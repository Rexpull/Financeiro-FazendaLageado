import { ParcelaFinanciamentoRepository } from "../repositories/ParcelaFinanciamentoRepository";
import { ParcelaFinanciamento } from "../models/ParcelaFinanciamento";
import { erroExclusao } from "../utils/verificarUsoRegistro";

export class ParcelaFinanciamentoController {
	private repository: ParcelaFinanciamentoRepository;

	constructor(repository: ParcelaFinanciamentoRepository) {
		this.repository = repository;
	}

	async handleRequest(req: Request): Promise<Response> {
		const url = new URL(req.url);
		const { pathname } = url;
		const { method } = req;

		const corsHeaders = {
			"Access-Control-Allow-Origin": "*",
			"Access-Control-Allow-Methods": "GET, POST, PUT, PATCH, DELETE, OPTIONS",
			"Access-Control-Allow-Headers": "Content-Type",
		};

		if (method === "OPTIONS") {
			return new Response(null, { status: 204, headers: corsHeaders });
		}

		try {
			if (method === "GET" && pathname === "/api/parcelaFinanciamento") {
				const parcelas = await this.repository.getAll();
				return new Response(JSON.stringify(parcelas), {
					headers: { ...corsHeaders, "Content-Type": "application/json" },
				});
			}

			// Parcelas de um contrato: /api/parcelaFinanciamento/financiamento/:idFinanciamento
			if (method === "GET" && pathname.startsWith("/api/parcelaFinanciamento/financiamento/")) {
				const raw = pathname.split("/")[4] ?? "";
				if (!/^\d+$/.test(raw)) {
					return new Response(JSON.stringify({ error: "ID do financiamento inválido" }), {
						status: 400,
						headers: { ...corsHeaders, "Content-Type": "application/json" },
					});
				}
				const parcelas = await this.repository.getByIdFinanciamento(parseInt(raw, 10));
				return new Response(JSON.stringify(parcelas), {
					headers: { ...corsHeaders, "Content-Type": "application/json" },
				});
			}

			// Parcelas vinculadas a um movimento bancário: /api/parcelaFinanciamento/:idMovimentoBancario
			if (method === "GET" && pathname.startsWith("/api/parcelaFinanciamento/")) {
				const idMovimentoBancario = parseInt(pathname.split("/")[3]);
				const parcelas = await this.repository.getByIdMovimentoBancario(idMovimentoBancario);
				return new Response(JSON.stringify(parcelas), {
				  headers: { ...corsHeaders, "Content-Type": "application/json" },
				});
			  }		

			if (method === "POST" && pathname === "/api/parcelaFinanciamento") {
				const body: ParcelaFinanciamento = await req.json();
				const id = await this.repository.create(body);
				return new Response(JSON.stringify({ id, message: "Parcela criada com sucesso!" }), {
					status: 201,
					headers: corsHeaders,
				});
			}

			// Partial payment: { valorPago, dt_liquidacao, idMovimentoBancario } → the parcela is split in two
			const parcial = /^\/api\/parcelaFinanciamento\/(\d+)\/pagamento-parcial$/.exec(pathname);
			if (method === "POST" && parcial) {
				const jsonHeaders = { ...corsHeaders, "Content-Type": "application/json" };
				const body = (await req.json().catch(() => null)) as { valorPago?: unknown; dt_liquidacao?: unknown; idMovimentoBancario?: unknown } | null;
				const valorPago = Number(body?.valorPago);
				const dt = String(body?.dt_liquidacao ?? "");
				const idMov = Number(body?.idMovimentoBancario);
				if (!/^\d{4}-\d{2}-\d{2}$/.test(dt) || !Number.isInteger(idMov) || idMov <= 0) {
					return new Response(JSON.stringify({ error: "Informe a data de liquidação e o lançamento bancário." }), { status: 400, headers: jsonHeaders });
				}
				try {
					const r = await this.repository.pagarParcialmente(Number(parcial[1]), { valorPago, dt_liquidacao: dt, idMovimentoBancario: idMov });
					return new Response(JSON.stringify(r), { status: 200, headers: jsonHeaders });
				} catch (error) {
					return new Response(JSON.stringify({ error: (error as Error).message }), { status: 400, headers: jsonHeaders });
				}
			}

			// One parcela paid by several debits: { pagamentos: [{ valor, idMovimentoBancario }], dt_liquidacao, quitar }
			const variosDebitos = /^\/api\/parcelaFinanciamento\/(\d+)\/pagamento-varios-debitos$/.exec(pathname);
			if (method === "POST" && variosDebitos) {
				const jsonHeaders = { ...corsHeaders, "Content-Type": "application/json" };
				const body = (await req.json().catch(() => null)) as { pagamentos?: unknown; dt_liquidacao?: unknown; quitar?: unknown } | null;
				const dt = String(body?.dt_liquidacao ?? "");
				const pagamentos = Array.isArray(body?.pagamentos)
					? (body!.pagamentos as Array<{ valor?: unknown; idMovimentoBancario?: unknown }>).map((p) => ({ valor: Number(p?.valor), idMovimentoBancario: Number(p?.idMovimentoBancario) }))
					: [];
				if (!/^\d{4}-\d{2}-\d{2}$/.test(dt) || pagamentos.length === 0) {
					return new Response(JSON.stringify({ error: "Informe a data de liquidação e os débitos que pagam a parcela." }), { status: 400, headers: jsonHeaders });
				}
				try {
					const r = await this.repository.pagarComVariosDebitos(Number(variosDebitos[1]), { pagamentos, dt_liquidacao: dt, quitar: body?.quitar === true });
					return new Response(JSON.stringify(r), { status: 200, headers: jsonHeaders });
				} catch (error) {
					return new Response(JSON.stringify({ error: (error as Error).message }), { status: 400, headers: jsonHeaders });
				}
			}

			if (method === "PUT" && pathname.startsWith("/api/parcelaFinanciamento/")) {
				const id = parseInt(pathname.split("/")[3]);
				const body: ParcelaFinanciamento = await req.json();
				await this.repository.update(id, body);
				return new Response(JSON.stringify({ message: "Parcela atualizada com sucesso!" }), {
					status: 200,
					headers: corsHeaders,
				});
			}

			if (method === "DELETE" && pathname.startsWith("/api/parcelaFinanciamento/")) {
				const jsonHeaders = { ...corsHeaders, "Content-Type": "application/json" };
				const raw = pathname.split("/")[3] ?? "";
				if (!/^\d+$/.test(raw)) {
					return new Response(JSON.stringify({ error: "ID da parcela inválido" }), { status: 400, headers: jsonHeaders });
				}
				const id = parseInt(raw, 10);
				try {
					await this.repository.deleteById(id);
				} catch (error) {
					// In use (liquidated / linked / referenced by Resultado) → 409 with a Portuguese message
					console.error(`Erro ao excluir parcela ${id}:`, error);
					const { status, message } = erroExclusao(error, "a parcela");
					return new Response(JSON.stringify({ error: message }), { status, headers: jsonHeaders });
				}
				return new Response(JSON.stringify({ message: "Parcela excluída com sucesso!" }), {
					status: 200,
					headers: corsHeaders,
				});
			}

			return new Response("Rota não encontrada", { status: 404, headers: corsHeaders });
		} catch (error) {
			return new Response(JSON.stringify({ error: "Erro no servidor", details: (error as Error).message }), {
				status: 500,
				headers: corsHeaders,
			});
		}
	}
}
