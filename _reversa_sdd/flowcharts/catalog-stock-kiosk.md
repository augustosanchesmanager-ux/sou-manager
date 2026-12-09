# Fluxograma — Módulo `catalog-stock-kiosk`

> Gerado pelo agente **Archaeologist** (Reversa) em `2026-12-05` | Confiança: `🟢 CONFIRMADO`

## 1. Fluxo Transacional de Estoque na Venda (`apply_inventory_sale_for_comanda`) e Estoque 360

```mermaid
flowchart TD
    SaleRpc["RPC apply_inventory_sale_for_comanda(tenantId, comandaId, key, userId)"] --> AuthCheck{"auth.uid() = userId?"}
    AuthCheck -->|"Não"| ErrAuth["RAISE EXCEPTION usuário não autenticado"]
    AuthCheck -->|"Sim"| LockComanda["SELECT comandas ... FOR UPDATE"]
    LockComanda --> LoopProd["Agrupa comanda_items por product_id"]
    LoopProd --> IdemCheck{"Chave inventory-sale-comanda já existe?"}
    IdemCheck -->|"Sim e consistente"| SkipItem["Incrementa idempotent_count e avança"]
    IdemCheck -->|"Sim e divergente"| ErrIdem["RAISE EXCEPTION conflito de idempotência"]
    IdemCheck -->|"Não"| LockProd["SELECT products ... FOR UPDATE"]
    LockProd --> QtyCheck{"stock_quantity >= item.quantity?"}
    QtyCheck -->|"Não"| ErrStock["RAISE EXCEPTION Estoque insuficiente"]
    QtyCheck -->|"Sim"| UpdateStock["UPDATE products SET stock_quantity = after; INSERT inventory_movements ('sale')"]
    UpdateStock --> MinCheck["SELECT check_minimum_stock(product_id)"]

    AuditPin["adjustInventoryWithPin(items, managerPin)"] --> ValPin["RPC validate_audit_pin(pin, tenantId)"]
    ValPin -->|"Inválido"| ErrPin["Throw PIN do Gestor inválido"]
    ValPin -->|"Válido"| DiffLoop["calculateInventoryDiscrepancy -> gera movimento 'inventory_adjustment'"]
```

## 2. Máquina de Estados e Temporizadores do Kiosk (`KioskPage`)

```mermaid
stateDiagram-v2
    [*] --> home : Carrega tenant_addons ('TOTEM_QR')
    home --> ambient : 15s sem atividade (se ambient_images > 0)
    ambient --> home : Toque/atividade do cliente
    home --> identify : Cliente escolhe serviço ou check-in
    identify --> schedule : Novo agendamento
    identify --> barber_feedback : Avaliar barbeiro
    identify --> shop_feedback : Avaliar barbearia (NPS)
    schedule --> home : Timeout de inatividade (resetToHome) ou conclusão
    barber_feedback --> home : Timeout de inatividade (resetToHome) ou envio
    shop_feedback --> home : Timeout de inatividade (resetToHome) ou envio
```
