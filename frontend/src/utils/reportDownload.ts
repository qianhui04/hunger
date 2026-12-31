// const jsPDF = require('jspdf'); // OR
import { jsPDF } from 'jspdf';


export function buildCSV(
    reportData: Record<string, unknown>,
    reportType?: string,
    startDate?: string,
    endDate?: string
): string {
    const rows: unknown[][] = [];

    // Report information
    rows.push(['Report', 'Details']);
    rows.push(['Organisation', 'ZERO HUNGER UM']);
    rows.push(['Report Type', getReportTitle(reportType ?? 'summary')]);
    rows.push([
        'Reporting Period',
        startDate && endDate
            ? `${startDate} to ${endDate}`
            : 'All available dates'
    ]);

    const today = new Date();

    const generatedDate = [
        today.getFullYear(),
        String(today.getMonth() + 1).padStart(2, '0'),
        String(today.getDate()).padStart(2, '0')
    ].join('-');

    rows.push(['Generated On', generatedDate]);

    rows.push([]);

    Object.entries(reportData).forEach(([key, value]) => {
        // Arrays of objects become tables.
        if (
            Array.isArray(value) &&
            value.length > 0 &&
            value.every(
                item =>
                    item !== null &&
                    typeof item === 'object' &&
                    !Array.isArray(item)
            )
        ) {
            const items = value as Record<string, unknown>[];
            const fields = [
                ...new Set(items.flatMap(item => Object.keys(item)))
            ];

            rows.push([formatColumnName(key)]);
            rows.push(fields.map(formatColumnName));

            items.forEach(item => {
                rows.push(
                    fields.map(field => formatCSVValue(item[field]))
                );
            });

            rows.push([]);
        } else if (
            value !== null &&
            typeof value === 'object' &&
            !Array.isArray(value)
        ) {
            // Nested objects become readable key-value rows.
            rows.push([formatColumnName(key), 'Value']);

            Object.entries(value as Record<string, unknown>).forEach(
                ([nestedKey, nestedValue]) => {
                    rows.push([
                        formatColumnName(nestedKey),
                        formatCSVValue(nestedValue)
                    ]);
                }
            );

            rows.push([]);
        } else {
            // Ordinary metrics remain label + value.
            rows.push([
                formatColumnName(key),
                Array.isArray(value)
                    ? value.map(item => formatCSVValue(item)).join('; ')
                    : formatCSVValue(value)
            ]);
        }
    });

    // Escape commas, quotes and line breaks according to CSV rules.
    return rows
        .map(row =>
            row
                .map(cell => {
                    const raw = String(cell ?? '');
                    const text = /^[\\s]*[=+@-]/.test(raw) && typeof cell !== 'number' ? "'" + raw : raw;
                    return `"${text.replace(/"/g, '""')}"`;
                })
                .join(',')
        )
        .join('\r\n');
}

function formatCSVValue(value: unknown): string {
    if (value === null || value === undefined) {
        return '';
    }

    if (Array.isArray(value)) {
        return value.map(item => formatCSVValue(item)).join('; ');
    }

    if (typeof value === 'object') {
        return JSON.stringify(value);
    }

    return String(value);
}

export function createCSVBlob(
    reportData: Record<string, unknown>,
    reportType?: string,
    startDate?: string,
    endDate?: string
): Blob {
    const csvContent = buildCSV(
        reportData,
        reportType,
        startDate,
        endDate
    );

    // BOM helps Excel display UTF-8 characters correctly.
    return new Blob(['\uFEFF', csvContent], {
        type: 'text/csv;charset=utf-8;'
    });
}

export function downloadCSV(
    reportData: Record<string, unknown>,
    fileName: string,
    reportType?: string,
    startDate?: string,
    endDate?: string
) {
    const blob = createCSVBlob(
        reportData,
        reportType,
        startDate,
        endDate
    );

    const url = window.URL.createObjectURL(blob);
    const link = document.createElement('a');

    link.href = url;
    link.download = fileName;
    link.click();

    window.URL.revokeObjectURL(url);
}

function formatColumnName(key: string): string {
    return key
        .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
        .replace(/([A-Z])([A-Z][a-z])/g, "$1 $2")
        .replace(/[_-]+/g, " ")
        .trim()
        .replace(/\s+/g, " ")
        .replace(/\b\w/g, char => char.toUpperCase());
}

function getReportTitle(reportType: string): string {
    const titles: Record<string, string> = {
        summary: "Overall Summary Report",
        "food-listings": "Food Listings Report",
        "user-activity": "User Activity Report",
        "location-activity": "Location Activity Report",
        "waste-reduction": "Food Waste Reduction Report",
    };

    return titles[reportType] ?? "Zero Hunger UM Report";
}

function createPDFDocument(
    reportData: Record<string, unknown>,
    startDate?: string,
    endDate?: string,
    reportType?: string
): jsPDF {
    const doc = new jsPDF();

    const pageWidth = doc.internal.pageSize.getWidth();
    const pageHeight = doc.internal.pageSize.getHeight();
    const margin = 14;
    const contentWidth = pageWidth - margin * 2;

    const generatedDate = new Date().toLocaleDateString("en-MY", {
        day: "2-digit",
        month: "short",
        year: "numeric",
        timeZone: 'Asia/Kuala_Lumpur',
    });

    const reportTitle = getReportTitle(reportType ?? "summary");
    const darkGreen: [number, number, number] = [31, 78, 58];
    const lightGreen: [number, number, number] = [232, 241, 234];
    const grey: [number, number, number] = [100, 110, 105];

    // Green header background
    doc.setFillColor(...darkGreen);
    doc.rect(0, 0, pageWidth, 48, "F");

    // Project name
    doc.setTextColor(255, 255, 255);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(10);
    doc.text("ZERO HUNGER UM", margin, 13);

    // Report title
    doc.setFontSize(19);
    doc.text(reportTitle, margin, 25);

    // Subtitle
    doc.setFont("helvetica", "normal");
    doc.setFontSize(9);
    doc.setTextColor(225, 235, 228);
    doc.text("UNIVERSITI MALAYA  |  FOOD SHARING ADMINISTRATION", margin, 33);

    // Reporting metadata area
    doc.setFillColor(...lightGreen);
    doc.rect(margin, 54, contentWidth, 24, "F");

    doc.setTextColor(...darkGreen);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8);
    doc.text("REPORTING PERIOD", margin + 4, 62);
    doc.text("GENERATED ON", pageWidth / 2 + 4, 62);

    doc.setFont("helvetica", "normal");
    doc.setFontSize(9);
    doc.setTextColor(40, 50, 45);

    doc.text(
        startDate && endDate
            ? `${startDate} to ${endDate}`
            : "All available dates",
        margin + 4,
        70
    );

    doc.text(generatedDate, pageWidth / 2 + 4, 70);

    // Reset text color for the report body
    doc.setTextColor(0, 0, 0);

    let y = 90;

    function checkPageSpace(requiredHeight: number) {
        const footerSpace = 22;
        const bottomLimit = pageHeight - footerSpace;

        if (y + requiredHeight > bottomLimit) {
            doc.addPage();
            y = 20;
        }
    }

    function drawTable(
        title: string,
        items: Record<string, unknown>[]
    ) {
        if (items.length === 0) return;

        const fields = Object.keys(items[0]);
        const headers = fields.map(formatColumnName);
        const columnCount = headers.length;

        const padding = 2;
        const minColumnWidth = 15;

        // Estimate each column's natural width from its header and values.
        const columnWeights = headers.map((header, index) => {
            doc.setFont("helvetica", "bold");
            doc.setFontSize(8);

            const headerWidth = doc.getTextWidth(header);

            doc.setFont("helvetica", "normal");

            const maxContentWidth = Math.max(
                0,
                ...items.map(item => {
                    const value = String(item[fields[index]] ?? "");

                    return doc.getTextWidth(value);
                })
            );

            // Limit how much a very long value can influence the width.
            return Math.max(
                minColumnWidth,
                Math.min(Math.max(headerWidth, maxContentWidth) + padding * 2, 60)
            );
        });

        const totalWeight = columnWeights.reduce(
            (sum, width) => sum + width,
            0
        );

        // Distribute the available width proportionally across all columns.
        const widths = columnWeights.map(
            weight => (weight / totalWeight) * contentWidth
        );

        const lineHeight = 5;

        function drawRow(
            cells: unknown[],
            isHeader = false,
            rank = 0
        ) {
            const textLines = cells.map((cell, index) => {
                const text = String(cell ?? '');
                return doc.splitTextToSize(
                    text,
                    widths[index] - padding * 2
                ) as string[];
            });

            const maxLines = Math.max(
                ...textLines.map(lines => lines.length),
                1
            );

            const rowHeight = maxLines * lineHeight + padding * 2;

            const previousPage = doc.getNumberOfPages();

            checkPageSpace(rowHeight);

            const pageChanged = doc.getNumberOfPages() > previousPage;

            if (pageChanged && !isHeader) {
                drawRow(headers, true);
            }

            // Background color
            if (isHeader) {
                doc.setFillColor(31, 78, 58);
                doc.rect(margin, y, contentWidth, rowHeight, "F");
            } else if (rank % 2 === 0) {
                doc.setFillColor(242, 246, 243);
                doc.rect(margin, y, contentWidth, rowHeight, "F");
            }

            let x = margin;

            cells.forEach((_, index) => {
                // Light horizontal divider instead of heavy cell borders
                doc.setDrawColor(220, 228, 222);
                doc.setLineWidth(0.2);
                doc.line(x, y + rowHeight, x + widths[index], y + rowHeight);

                doc.setFont(
                    "helvetica",
                    isHeader ? "bold" : "normal"
                );
                doc.setFontSize(8);
                doc.setTextColor(
                    ...(isHeader
                        ? [255, 255, 255] as [number, number, number]
                        : [45, 55, 48] as [number, number, number])
                );

                doc.text(
                    textLines[index],
                    x + padding,
                    y + padding + lineHeight - 1
                );

                x += widths[index];
            });

            // Reset drawing and text settings for subsequent content
            doc.setTextColor(0, 0, 0);
            doc.setDrawColor(0, 0, 0);

            y += rowHeight;
        }
        checkPageSpace(15);

        doc.setFontSize(12);
        doc.setFont('helvetica', 'bold');
        doc.text(formatColumnName(title), margin, y);
        y += 5;

        drawRow(headers, true);

        items.forEach((item, index) => {
            drawRow(
                fields.map(field => item[field] ?? ''),
                false,
                index + 1
            );
        });

        y += 8;
    }

    const d = reportData as Record<string, any>;
    const kind = reportType ?? 'summary';
    const fmt = (v: unknown, unit = '') => v == null ? 'N/A' : typeof v === 'number' ? v.toLocaleString('en-MY', {maximumFractionDigits: 2}) + unit : String(v);
    function heading(label: string) {
        checkPageSpace(24);
        doc.setFont('helvetica','bold'); doc.setFontSize(13); doc.setTextColor(...darkGreen);
        doc.text(label, margin, y); y += 9;
    }
    function cards(items: [string, unknown, string?][]) {
        const width = (contentWidth - 8)/3;
        for(let i=0;i<items.length;i+=3) {
            checkPageSpace(25);
            items.slice(i,i+3).forEach(([label,value,unit],j)=>{
                const x=margin+j*(width+4);
                doc.setFillColor(...lightGreen); doc.roundedRect(x,y,width,22,2,2,'F');
                doc.setFont('helvetica','normal'); doc.setFontSize(8); doc.setTextColor(...grey);
                doc.text(label,x+3,y+6);
                doc.setFont('helvetica','bold'); doc.setFontSize(16); doc.setTextColor(...darkGreen);
                doc.text(fmt(value,unit),x+3,y+16);
            });
            y+=26;
        }
        y+=4;
    }
    function bars(title:string, rows: {name:string; offered:number; collected:number}[]) {
        if(!rows.length)return;
        checkPageSpace(22+rows.length*12);
        heading(title);
        const max=Math.max(1,...rows.map(r=>Math.max(r.offered,r.collected)));
        const w=contentWidth-72;
        doc.setFontSize(8); doc.setFont('helvetica','normal');
        for(const row of rows){
            doc.setTextColor(...grey); doc.text(doc.splitTextToSize(row.name,58).slice(0,2),margin,y+3);
            doc.setFillColor(205,222,210); doc.rect(margin+60,y,w*row.offered/max,3,'F');
            doc.setFillColor(...darkGreen); doc.rect(margin+60,y+4,w*row.collected/max,3,'F');
            y+=12;
        }
        doc.setTextColor(...grey); doc.text('Light green: offered / registered    Dark green: collected / active',margin,y); y+=10;
    }
    const table = (title:string, rows:any[], project:(r:any)=>Record<string,unknown>) => {
        if(rows?.length) drawTable(title,rows.map(project));
    };
    heading('01 Performance Overview');
    if(kind==='summary'||kind==='food-listings'){
        cards([['Food Listings',d.totalFoodListings??d.data_coverage],['Food Offered',d.totalFoodOffered,' pax'],['Food Collected',d.totalPaxDistributed,' pax'],['Fulfilment Rate',d.fulfilmentRate,'%'],['Remaining Portions',d.totalPaxRemaining],kind==='summary'?['Estimated Food Saved',d.totalFoodSaved,' kg']:['Avg. Pickup Window',d.averagePickUpDuration,' hrs']]);
        if(kind==='summary'){
            const rows=d.weeklyDistribution||[];
            bars('02 Weekly Distribution',rows.slice(-8).map((r:any)=>({name:r.week_start,offered:r.offered,collected:r.collected})));
            table('Weekly Distribution Details',rows,r=>({'Week Starting':r.week_start,Offered:r.offered,Collected:r.collected,Rate:fmt(r.offered?100*r.collected/r.offered:null,'%')}));
            if(d.completedListings!=null) cards([['Not Available Listings',d.completedListings],['Expired or Cancelled Claim',d.cancelledOrExpiredListings]]);
        }else{
            const types=d.foodTypePerformance||[];
            bars('02 Food Type Performance',[...types].sort((a,b)=>b.offered-a.offered).slice(0,5).map(r=>({name:r.food_type,offered:r.offered,collected:r.collected})));
            table('Food Type Details',types,r=>({'Food Type':r.food_type,Offered:r.offered,Collected:r.collected,Rate:fmt(r.offered?100*r.collected/r.offered:null,'%')}));
            table('03 Distribution Timing',d.distributionTiming,r=>({Period:r.period,Offered:r.offered,Collected:r.collected,Rate:fmt(r.offered?100*r.collected/r.offered:null,'%')}));
            table('Dietary Preferences',d.dietary_preferences,r=>({Preference:r.name,Listings:r.value}));
        }
    }else if(kind==='user-activity'){
        cards([['Registered Users',d.totalRegisteredUsers],['Active Users',d.totalActiveUsers],['Beneficiaries',d.totalUsersSuccessfullyClaimed],['Successful Claims',d.totalSuccessfulClaims],['Cancelled Claims',d.totalCancelledClaims],['Collections per Beneficiary',d.totalUsersSuccessfullyClaimed?d.totalSuccessfulClaims/d.totalUsersSuccessfullyClaimed:null]]);
        bars('02 Participation Analysis',[{name:'Providers',offered:d.totalProviders,collected:d.activeProviders},{name:'Receivers',offered:d.totalReceivers,collected:d.activeReceivers},{name:'All Users',offered:d.totalRegisteredUsers,collected:d.totalActiveUsers}].filter(r=>Number.isFinite(r.offered)&&Number.isFinite(r.collected)));
        table('Participation Details',[{role:'Providers',total:d.totalProviders,active:d.activeProviders},{role:'Receivers',total:d.totalReceivers,active:d.activeReceivers}],r=>({Role:r.role,Registered:fmt(r.total),Active:fmt(r.active)}));
    }else if(kind==='location-activity'){
        const rows=d.mostPickUpLocation||[];
        const offered=rows.reduce((s:number,r:any)=>s+Number(r.pax_offered||0),0);
        const collected=rows.reduce((s:number,r:any)=>s+Number(r.pax_distributed||0),0);
        cards([['Food Offered',offered,' pax'],['Food Collected',collected,' pax'],['Fulfilment Rate',offered?100*collected/offered:null,'%']]);
        bars('02 Location Distribution',[...rows].sort((a,b)=>b.pax_offered-a.pax_offered).slice(0,5).map(r=>({name:r.pickup_location,offered:r.pax_offered||0,collected:r.pax_distributed||0})));
        table('03 Location Performance',rows,r=>({'Pickup Location':r.pickup_location,Offered:fmt(r.pax_offered),Collected:r.pax_distributed,Rate:fmt(r.fulfilment_rate,'%')}));
    }else if(kind==='waste-reduction'){
        const pair=d.foodOfferedVsCollected||{};
        cards([['Estimated Food Recovered',d.estimatedFoodSavedKg,' kg'],['Food Offered',pair.offered,' pax'],['Food Collected',pair.collected,' pax'],['Collection Rate',d.foodCollectionRate,'%'],['Unclaimed Portions',d.unclaimedPortions],['Collections in Period',d.totalPaxSuccessfullyServed]]);
        table('02 Food Recovery Trend',d.foodSavedTrend,r=>({Date:r.date,'Estimated kg':fmt(r.foodSavedKg)}));
    }
    function analysisParagraph(label: string, value: unknown) {
        if (value == null || value === '') return;
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(10);
        checkPageSpace(15);
        doc.setTextColor(31, 78, 58);
        doc.text(label, margin, y);
        y += 6;
        doc.setFont('helvetica', 'normal');
        doc.setTextColor(70, 80, 74);
        const lines = doc.splitTextToSize(String(value), contentWidth) as string[];
        for (const line of lines) {
            checkPageSpace(6);
            doc.text(line, margin, y);
            y += 5;
        }
        y += 4;
    }
    if (Array.isArray(reportData.keyFindingsAndRecommendations)) {
        checkPageSpace(22);
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(14);
        doc.setTextColor(31, 78, 58);
        doc.text('Key Findings & Recommendations', margin, y);
        y += 9;
        for (const [index, item] of reportData.keyFindingsAndRecommendations.entries()) {
            doc.setFontSize(10); doc.setFont('helvetica','normal');
            const values = [item.finding,item.recommendation,item.expected_impact,item.follow_up_indicators];
            const height = values.reduce((sum,value)=>sum+(value?doc.splitTextToSize(String(value),contentWidth).length*5+10:0),0);
            checkPageSpace(Math.min(height, pageHeight-45));
            analysisParagraph('Key Finding ' + (index + 1), item.finding);
            analysisParagraph('Strategic Recommendation', item.recommendation);
            analysisParagraph('Expected Impact', item.expected_impact);
            analysisParagraph('Suggested Follow-up Indicators', item.follow_up_indicators);
        }
        analysisParagraph('Overall Conclusion', reportData.conclusion);
        analysisParagraph('Data Limitations', reportData.dataLimitations);
    }

    const totalPages = doc.getNumberOfPages();

    for (let page = 1; page <= totalPages; page++) {
        doc.setPage(page);

        // Footer divider
        doc.setDrawColor(220, 228, 222);
        doc.setLineWidth(0.3);
        doc.line(
            margin,
            pageHeight - 14,
            pageWidth - margin,
            pageHeight - 14
        );

        // Project name
        doc.setFont("helvetica", "normal");
        doc.setFontSize(8);
        doc.setTextColor(100, 110, 105);

        doc.text(
            "ZERO HUNGER UM | ADMIN REPORT",
            margin,
            pageHeight - 8
        );

        // Page number
        doc.text(
            `Page ${page} of ${totalPages}`,
            pageWidth - margin,
            pageHeight - 8,
            { align: "right" }
        );
    }

    doc.setTextColor(0, 0, 0);

    return doc;
}

export function getPDFFileSize(
    reportData: Record<string, unknown>,
    startDate?: string,
    endDate?: string
): number {
    const doc = createPDFDocument(
        reportData,
        startDate,
        endDate
    );

    return doc.output('blob').size;
}

export function createPDFBlob(
    reportData: Record<string, unknown>,
    startDate?: string,
    endDate?: string,
    reportType?: string
): Blob {
    const doc = createPDFDocument(
        reportData,
        startDate,
        endDate,
        reportType
    );

    return doc.output('blob');
}

export function downloadPDF(
    reportData: Record<string, unknown>,
    fileName: string,
    startDate?: string,
    endDate?: string,
    reportType?: string
) {
    const doc = createPDFDocument(
        reportData,
        startDate,
        endDate,
        reportType
    );

    doc.save(fileName);
}

export function getCSVFileSize(
    reportData: Record<string, unknown>
): number {
    const csvContent = buildCSV(reportData);

    const blob = new Blob([csvContent], {
        type: 'text/csv;charset=utf-8;'
    });

    return blob.size;
}