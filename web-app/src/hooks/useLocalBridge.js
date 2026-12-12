import { useCallback, useEffect, useState } from 'react';
import { BRIDGE_POLL_INTERVAL_MS } from '../config/appLinks';
import {
  checkBridgeStatus,
  fetchBridgePrinters,
  fetchBridgeScanners,
} from '../utils/bridgeClient';

function getPrinterKey(printer) {
  return printer?.name || printer?.deviceId || '';
}

function getScannerKey(scanner) {
  return scanner?.deviceId || scanner?.id || '';
}

export function useLocalBridge({
  includePrinters = false,
  includeScanners = false,
} = {}) {
  const [bridgeOnline, setBridgeOnline] = useState(false);
  const [printers, setPrinters] = useState([]);
  const [selectedPrinter, setSelectedPrinter] = useState('');
  const [scanners, setScanners] = useState([]);
  const [selectedScanner, setSelectedScanner] = useState('');
  const [scannersLoading, setScannersLoading] = useState(false);

  const refreshPrinters = useCallback(async () => {
    const { printers: list, defaultPrinter } = await fetchBridgePrinters();
    setPrinters(list);
    setSelectedPrinter((current) => {
      if (current && list.some((p) => getPrinterKey(p) === current)) {
        return current;
      }
      return defaultPrinter || getPrinterKey(list[0]);
    });
    return list;
  }, []);

  const refreshScanners = useCallback(async ({ showSpinner = false } = {}) => {
    if (showSpinner) setScannersLoading(true);
    try {
      const { scanners: list } = await fetchBridgeScanners();
      setScanners(list);
      setSelectedScanner((current) => {
        if (current && list.some((s) => getScannerKey(s) === current)) {
          return current;
        }
        return getScannerKey(list[0]);
      });
      return list;
    } finally {
      if (showSpinner) setScannersLoading(false);
    }
  }, []);

  const refreshDevices = useCallback(async () => {
    await Promise.all([
      includePrinters ? refreshPrinters() : Promise.resolve([]),
      includeScanners ? refreshScanners() : Promise.resolve([]),
    ]);
  }, [includePrinters, includeScanners, refreshPrinters, refreshScanners]);

  useEffect(() => {
    let active = true;

    async function poll() {
      const { online } = await checkBridgeStatus();
      if (!active) return;
      setBridgeOnline(online);

      if (online) {
        if (includePrinters) {
          const { printers: list, defaultPrinter } = await fetchBridgePrinters();
          if (active) {
            setPrinters(list);
            setSelectedPrinter((current) => {
              if (current && list.some((p) => getPrinterKey(p) === current)) {
                return current;
              }
              return defaultPrinter || getPrinterKey(list[0]);
            });
          }
        }
        if (includeScanners) {
          const { scanners: list } = await fetchBridgeScanners();
          if (active) {
            setScanners(list);
            setSelectedScanner((current) => {
              if (current && list.some((s) => getScannerKey(s) === current)) {
                return current;
              }
              return getScannerKey(list[0]);
            });
          }
        }
      }
    }

    poll();
    const timer = setInterval(poll, BRIDGE_POLL_INTERVAL_MS);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [includePrinters, includeScanners]);

  return {
    bridgeOnline,
    printers,
    selectedPrinter,
    setSelectedPrinter,
    scanners,
    selectedScanner,
    setSelectedScanner,
    scannersLoading,
    refreshPrinters,
    refreshScanners,
    refreshDevices,
  };
}
