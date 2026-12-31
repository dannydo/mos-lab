import type { InventoryLabelPrintMode, InventoryPrintLabelItemDto } from '@mos-lab/shared';
import { QrCodeImage } from '../_components/QrCodeImage';
import styles from './print.module.css';

interface InventoryLabelSheetsProps {
  pages: InventoryPrintLabelItemDto[][];
  mode: InventoryLabelPrintMode;
  source: 'order' | 'item';
}

export function InventoryLabelSheets({ pages, mode, source }: InventoryLabelSheetsProps) {
  return (
    <div className={styles.sheets}>
      {pages.map((group, pageIndex) => (
        <div key={pageIndex} className={styles.thermalPage}>
          {group.map((label, index) => {
            const { item } = label;
            const lot =
              label.first_inventory_warehouse_order_item_id ||
              (source === 'item' ? label.inventory_warehouse_item_id : label.inventory_warehouse_order_item_id);
            const name = item.is_temporary_brand
              ? item.inventory_item_name
              : `${item.inventory_item_name} - ${item.inventory_item_brand}`;
            return (
              <div key={index} className={styles.label}>
                <QrCodeImage text={label.scan_code} size={72} />
                <div className={styles.caption}>
                  {mode !== '104x12' && <strong>{name}</strong>}
                  <div>#{lot}</div>
                  {mode !== '104x12' && (
                    <>
                      <div>
                        #{item.inventory_item_id} {item.inventory_item_attribute}
                      </div>
                      <div>{label.date_created}</div>
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      ))}
    </div>
  );
}
