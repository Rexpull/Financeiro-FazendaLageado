import React, { useEffect, useMemo, useState } from 'react';
import { Button, Dialog, DialogActions, DialogContent, DialogTitle, IconButton, Typography } from '@mui/material';
import CloseIcon from '@mui/icons-material/Close';
import { brl } from '../../Utils/formatos';
import { somaValores, vencimentosDe, type LinhaContrato, type PeriodoPago } from './financiamentosRelatorio';
import TabelaContratosFinanciamento from './TabelaContratosFinanciamento';
import TabelaVencimentosFinanciamento from './TabelaVencimentosFinanciamento';

export type ConteudoModalContratos = {
	titulo: string;
	/** One short line saying what the value is */
	dica: string;
	linhas: LinhaContrato[];
	/** Highlighted column with each line's value in this context (absent: the "A vencer" column prevails) */
	colunaValor?: string;
	mostrarSituacao?: boolean;
	/** Parcelas paid in this period are highlighted (liquidados) */
	periodoPago?: PeriodoPago;
	/**
	 * "Compromissos financeiros" only: the unpaid parcelas of the bar, one per row (due date, bank/creditor,
	 * rate, guarantee). `prefixo` is the start of the due dates of the bar ('2026-12', '2026' or '').
	 */
	vencimentos?: { prefixo: string; hoje: string };
};

/** Contracts behind a value of the report (KPI, tomador or chart bar), with expandable parcelas. */
const ModalContratosFinanciamento: React.FC<{
	conteudo: ConteudoModalContratos | null;
	onClose: () => void;
	onVerContrato?: (idFinanciamento: number) => void;
}> = ({ conteudo, onClose, onVerContrato }) => {
	const total = conteudo ? (conteudo.colunaValor ? somaValores(conteudo.linhas) : somaValores(conteudo.linhas.map((l) => ({ valor: l.contrato.valorVincendo })))) : 0;
	const [modo, setModo] = useState<'vencimento' | 'contrato'>('vencimento');
	// Every opening starts by due date
	useEffect(() => setModo('vencimento'), [conteudo]);
	const vencimentos = useMemo(
		() => (conteudo?.vencimentos ? vencimentosDe(conteudo.linhas, conteudo.vencimentos.prefixo) : null),
		[conteudo],
	);
	const porVencimento = !!vencimentos && modo === 'vencimento';
	return (
		<Dialog open={!!conteudo} onClose={onClose} fullWidth maxWidth="lg" aria-labelledby="modal-contratos-fin-titulo">
			<DialogTitle id="modal-contratos-fin-titulo" sx={{ pr: 6, fontWeight: 700, pb: 0.5 }}>
				{conteudo?.titulo}
				<IconButton aria-label="Fechar" onClick={onClose} sx={{ position: 'absolute', right: 8, top: 8 }}>
					<CloseIcon />
				</IconButton>
			</DialogTitle>
			{conteudo && (
				<Typography variant="body2" color="text.secondary" sx={{ px: 3, pb: 1.5 }}>
					{conteudo.dica} {porVencimento ? 'Clique no título de uma coluna para ordenar.' : 'Clique no contrato para ver as parcelas.'}
				</Typography>
			)}
			{vencimentos && (
				<div role="tablist" aria-label="Como listar" className="mx-6 mb-3 inline-flex self-start gap-1 rounded-lg bg-gray-100 p-1">
					{(
						[
							['vencimento', 'Por vencimento'],
							['contrato', 'Por contrato'],
						] as const
					).map(([id, rotulo]) => (
						<button
							key={id}
							type="button"
							role="tab"
							aria-selected={modo === id}
							onClick={() => setModo(id)}
							className={`px-3 py-1.5 rounded-md text-sm font-medium ${modo === id ? 'bg-white text-blue-700 shadow-sm' : 'text-gray-600 hover:text-gray-900'}`}
						>
							{rotulo}
						</button>
					))}
				</div>
			)}
			<DialogContent dividers sx={{ px: { xs: 0, sm: 3 }, pt: 0 }}>
				{conteudo && (
					// overflow-clip, not overflow-hidden: hidden would break the sticky table header inside the dialog
					<div className="sm:border sm:border-gray-200 sm:rounded-lg sm:mt-3 overflow-clip">
						{porVencimento ? (
							<TabelaVencimentosFinanciamento vencimentos={vencimentos!} hoje={conteudo.vencimentos!.hoje} />
						) : (
							<TabelaContratosFinanciamento
								linhas={conteudo.linhas}
								colunaValor={conteudo.colunaValor}
								mostrarSituacao={conteudo.mostrarSituacao}
								periodoPago={conteudo.periodoPago}
								onVerContrato={onVerContrato}
								vazio="Nenhum contrato."
							/>
						)}
					</div>
				)}
			</DialogContent>
			<DialogActions sx={{ px: 3, justifyContent: 'flex-end', gap: 2, flexWrap: 'wrap' }}>
				{conteudo && (
					<Typography sx={{ fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}>
						{porVencimento ? `${vencimentos!.length} ${vencimentos!.length === 1 ? 'parcela' : 'parcelas'} · ` : ''}
						{conteudo.linhas.length} {conteudo.linhas.length === 1 ? 'contrato' : 'contratos'} · {conteudo.colunaValor ?? 'A vencer'}: {brl(total)}
					</Typography>
				)}
				<Button onClick={onClose} variant="outlined" color="inherit">
					Fechar
				</Button>
			</DialogActions>
		</Dialog>
	);
};

export default ModalContratosFinanciamento;
