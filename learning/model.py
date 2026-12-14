"""Goal-conditioned Transformer policy over the four actions."""

from __future__ import annotations

from dataclasses import asdict, dataclass

import torch
from torch import nn

from .tokenizer import MAX_LEN, PAD, VOCAB


@dataclass
class ModelConfig:
    vocab_size: int = len(VOCAB)
    max_len: int = MAX_LEN
    d_model: int = 64
    n_layers: int = 2
    n_heads: int = 4
    d_ff: int = 128
    dropout: float = 0.1
    n_actions: int = 4

    def to_dict(self) -> dict:
        return asdict(self)


class PolicyNet(nn.Module):
    """Token + position + segment embeddings, pre-LN encoder, CLS -> 4 logits."""

    def __init__(self, cfg: ModelConfig):
        super().__init__()
        self.cfg = cfg
        self.tok = nn.Embedding(cfg.vocab_size, cfg.d_model, padding_idx=PAD)
        self.pos = nn.Embedding(cfg.max_len, cfg.d_model)
        self.seg = nn.Embedding(3, cfg.d_model)
        layer = nn.TransformerEncoderLayer(
            cfg.d_model, cfg.n_heads, cfg.d_ff, cfg.dropout, batch_first=True, norm_first=True
        )
        self.encoder = nn.TransformerEncoder(layer, cfg.n_layers, enable_nested_tensor=False)
        self.norm = nn.LayerNorm(cfg.d_model)
        self.head = nn.Linear(cfg.d_model, cfg.n_actions)

    def forward(self, ids: torch.Tensor, segs: torch.Tensor) -> torch.Tensor:
        """ids, segs: (B, T) long. Returns unmasked logits (B, n_actions)."""
        pos = torch.arange(ids.shape[1], device=ids.device)
        x = self.tok(ids) + self.pos(pos)[None] + self.seg(segs)
        x = self.encoder(x, src_key_padding_mask=ids == PAD)
        return self.head(self.norm(x[:, 0]))


def masked_log_softmax(logits: torch.Tensor, mask: torch.Tensor) -> torch.Tensor:
    """Illegal actions get -inf before log-softmax. Rows must have a legal action."""
    return torch.log_softmax(logits.masked_fill(~mask, float("-inf")), dim=-1)


def collate(batch: list[tuple[list[int], list[int]]]) -> tuple[torch.Tensor, torch.Tensor]:
    """Right-pad to the longest sequence in the batch."""
    T = max(len(ids) for ids, _ in batch)
    ids = torch.full((len(batch), T), PAD, dtype=torch.long)
    segs = torch.zeros((len(batch), T), dtype=torch.long)
    for i, (a, s) in enumerate(batch):
        ids[i, : len(a)] = torch.tensor(a)
        segs[i, : len(s)] = torch.tensor(s)
    return ids, segs
